import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import rls
from app.core.errors import AppError
from app.modules.patients.models import (
    Allergy,
    Condition,
    Consent,
    EmergencyContact,
    MedicationStatement,
    Patient,
)
from app.modules.patients.schemas import (
    PATIENT_STEPS,
    REQUIRED_STEPS,
    SKIPPABLE_STEPS,
    AboutIn,
    AllergiesIn,
    AllergyIn,
    BodyIn,
    ConditionIn,
    ConsentIn,
    EmergencyContactIn,
    HistoryIn,
    LifestyleIn,
    MedicineIn,
    MedicinesIn,
    PatientOnboardingOut,
)

CONSENT_VERSION = "2026-12"


async def get_or_create_patient(session: AsyncSession, user_id: uuid.UUID) -> Patient:
    patient = await session.scalar(select(Patient).where(Patient.user_id == user_id))
    if patient is None:
        patient = Patient(user_id=user_id, completed_steps=[], preferred_language="en")
        session.add(patient)
        await session.flush()
        await session.refresh(patient)
        # The new record's rows (consents, allergies...) belong to this patient from now on.
        ctx = session.info.get("rls")
        if ctx is not None and ctx.role == "patient":
            await rls.set_context(session, rls.Context("patient", user_id, patient.id))
    return patient


async def is_onboarding_complete(session: AsyncSession, user_id: uuid.UUID) -> bool:
    completed_at = await session.scalar(
        select(Patient.onboarding_completed_at).where(Patient.user_id == user_id)
    )
    return completed_at is not None


def _mark(patient: Patient, step: str) -> None:
    if step not in patient.completed_steps:
        # Reassign so SQLAlchemy notices the JSONB change.
        patient.completed_steps = [*patient.completed_steps, step]


def to_out(patient: Patient) -> PatientOnboardingOut:
    done = set(patient.completed_steps)
    consents = {c.kind: c.granted for c in patient.consents}
    return PatientOnboardingOut(
        completed_steps=[s for s in PATIENT_STEPS if s in done],
        next_step=next((s for s in PATIENT_STEPS if s not in done), None),
        is_complete=patient.onboarding_completed_at is not None,
        first_name=patient.first_name,
        last_name=patient.last_name,
        date_of_birth=patient.date_of_birth,
        sex=patient.sex,
        preferred_language=patient.preferred_language,
        height_cm=patient.height_cm,
        weight_kg=patient.weight_kg,
        blood_group=patient.blood_group,
        conditions=[
            ConditionIn(name=c.name, status=c.status, kind=c.kind) for c in patient.conditions
        ],  # type: ignore[arg-type]
        no_known_allergies=patient.no_known_allergies,
        allergies=[
            AllergyIn(
                substance=a.substance, category=a.category, reaction=a.reaction, severity=a.severity
            )  # type: ignore[arg-type]
            for a in patient.allergies
        ],
        no_current_medicines=patient.no_current_medicines,
        medicines=[
            MedicineIn(name=m.name, dose=m.dose, frequency=m.frequency)
            for m in patient.medicines
            if m.medication_request_id is None
        ],
        smoking=patient.smoking,
        alcohol=patient.alcohol,
        activity=patient.activity,
        emergency_contact=(
            EmergencyContactIn(
                name=patient.emergency_contact.name,
                relationship=patient.emergency_contact.relationship,
                phone=patient.emergency_contact.phone,
            )
            if patient.emergency_contact
            else None
        ),
        consent=(
            ConsentIn(
                ai_records=consents.get("ai_records", False),
                privacy=consents.get("privacy", False),
                terms=consents.get("terms", False),
            )
            if consents
            else None
        ),
    )


async def _save(session: AsyncSession, patient: Patient, step: str) -> PatientOnboardingOut:
    _mark(patient, step)
    await session.commit()
    await session.refresh(patient)
    return to_out(patient)


async def save_about(
    session: AsyncSession, patient: Patient, data: AboutIn
) -> PatientOnboardingOut:
    patient.first_name = data.first_name
    patient.last_name = data.last_name
    patient.date_of_birth = data.date_of_birth
    patient.sex = data.sex
    patient.preferred_language = data.preferred_language
    return await _save(session, patient, "about")


async def save_body(session: AsyncSession, patient: Patient, data: BodyIn) -> PatientOnboardingOut:
    patient.height_cm = data.height_cm
    patient.weight_kg = data.weight_kg
    patient.blood_group = data.blood_group
    return await _save(session, patient, "body")


async def save_history(
    session: AsyncSession, patient: Patient, data: HistoryIn
) -> PatientOnboardingOut:
    patient.conditions = [
        Condition(name=c.name.strip(), status=c.status, kind=c.kind) for c in data.conditions
    ]
    return await _save(session, patient, "history")


async def save_allergies(
    session: AsyncSession, patient: Patient, data: AllergiesIn
) -> PatientOnboardingOut:
    patient.no_known_allergies = data.no_known_allergies
    patient.allergies = [
        Allergy(
            substance=a.substance.strip(),
            category=a.category,
            reaction=a.reaction,
            severity=a.severity,
        )
        for a in data.allergies
    ]
    return await _save(session, patient, "allergies")


async def save_medicines(
    session: AsyncSession, patient: Patient, data: MedicinesIn
) -> PatientOnboardingOut:
    patient.no_current_medicines = data.no_current_medicines
    # Only the patient's own list is replaced; medicines a doctor prescribed stay.
    prescribed = [m for m in patient.medicines if m.medication_request_id]
    patient.medicines = prescribed + [
        MedicationStatement(name=m.name.strip(), dose=m.dose, frequency=m.frequency)
        for m in data.medicines
    ]
    return await _save(session, patient, "medicines")


async def save_lifestyle(
    session: AsyncSession, patient: Patient, data: LifestyleIn
) -> PatientOnboardingOut:
    patient.smoking, patient.alcohol, patient.activity = data.smoking, data.alcohol, data.activity
    return await _save(session, patient, "lifestyle")


async def save_emergency_contact(
    session: AsyncSession, patient: Patient, data: EmergencyContactIn
) -> PatientOnboardingOut:
    if patient.emergency_contact:
        patient.emergency_contact.name = data.name.strip()
        patient.emergency_contact.relationship = data.relationship.strip()
        patient.emergency_contact.phone = data.phone.strip()
    else:
        patient.emergency_contact = EmergencyContact(
            name=data.name.strip(), relationship=data.relationship.strip(), phone=data.phone.strip()
        )
    return await _save(session, patient, "emergency_contact")


async def save_consent(
    session: AsyncSession, patient: Patient, data: ConsentIn
) -> PatientOnboardingOut:
    now = datetime.now(UTC)
    existing = {c.kind: c for c in patient.consents}
    for kind, granted in (
        ("ai_records", data.ai_records),
        ("privacy", data.privacy),
        ("terms", data.terms),
    ):
        if kind in existing:
            existing[kind].granted, existing[kind].version, existing[kind].decided_at = (
                granted,
                CONSENT_VERSION,
                now,
            )
        else:
            patient.consents.append(
                Consent(kind=kind, granted=granted, version=CONSENT_VERSION, decided_at=now)
            )
    return await _save(session, patient, "consent")


async def skip_step(session: AsyncSession, patient: Patient, step: str) -> PatientOnboardingOut:
    if step not in SKIPPABLE_STEPS:
        raise AppError("This step can't be skipped.", code="step_required")
    return await _save(session, patient, step)


async def complete(session: AsyncSession, patient: Patient) -> PatientOnboardingOut:
    missing = sorted(REQUIRED_STEPS - set(patient.completed_steps), key=PATIENT_STEPS.index)
    if missing:
        raise AppError(
            "Some steps aren't finished yet.",
            code="onboarding_incomplete",
            details={"missing": missing},
        )
    consents = {c.kind: c.granted for c in patient.consents}
    if not (consents.get("privacy") and consents.get("terms")):
        raise AppError(
            "Please accept the privacy notice and terms to continue.", code="consent_required"
        )
    if patient.onboarding_completed_at is None:
        patient.onboarding_completed_at = datetime.now(UTC)
    await session.commit()
    await session.refresh(patient)
    return to_out(patient)
