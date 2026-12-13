import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, ConflictError, NotFoundError
from app.modules.documents.models import Document
from app.modules.identity.models import User
from app.modules.notifications.service import (
    queue_doctor_approved_email,
    queue_doctor_rejected_email,
)
from app.modules.practitioners.models import Practitioner, VerificationStatus
from app.modules.practitioners.schemas import (
    DOCTOR_STEPS,
    AvailabilityIn,
    DoctorAboutIn,
    DoctorOnboardingOut,
    DoctorReviewOut,
    PracticeIn,
    RegistrationIn,
    SpecialtyIn,
    WeeklyHours,
)

EDITABLE = {VerificationStatus.DRAFT, VerificationStatus.REJECTED}


async def get_or_create(session: AsyncSession, user_id: uuid.UUID) -> Practitioner:
    doc = await session.scalar(select(Practitioner).where(Practitioner.user_id == user_id))
    if doc is None:
        doc = Practitioner(
            user_id=user_id,
            languages=[],
            consultation_types=[],
            weekly_hours=[],
            completed_steps=[],
            verification_status=VerificationStatus.DRAFT,
        )
        session.add(doc)
        await session.flush()
        await session.refresh(doc)
    return doc


async def verification_status(session: AsyncSession, user_id: uuid.UUID) -> str:
    status = await session.scalar(
        select(Practitioner.verification_status).where(Practitioner.user_id == user_id)
    )
    return status or VerificationStatus.DRAFT


def to_out(p: Practitioner) -> DoctorOnboardingOut:
    done = set(p.completed_steps)
    return DoctorOnboardingOut(
        completed_steps=[s for s in DOCTOR_STEPS if s in done],
        next_step=next((s for s in DOCTOR_STEPS if s not in done), None),
        verification_status=p.verification_status,  # type: ignore[arg-type]
        rejection_reason=p.rejection_reason,
        full_name=p.full_name,
        gender=p.gender,
        languages=p.languages,
        specialty=p.specialty,
        sub_specialty=p.sub_specialty,
        qualifications=p.qualifications,
        years_experience=p.years_experience,
        registration_number=p.registration_number,
        registration_council=p.registration_council,
        certificate_document_id=p.certificate_document_id,
        hospital=p.hospital,
        department=p.department,
        consultation_types=p.consultation_types,
        weekly_hours=[WeeklyHours(**h) for h in p.weekly_hours],
        slot_minutes=p.slot_minutes,
        submitted_at=p.submitted_at,
    )


def _ensure_editable(p: Practitioner) -> None:
    if p.verification_status not in EDITABLE:
        raise ConflictError(
            "Your details are being reviewed, so they can't be changed right now.",
            code="under_review",
        )


async def _save(session: AsyncSession, p: Practitioner, step: str) -> DoctorOnboardingOut:
    if step not in p.completed_steps:
        p.completed_steps = [*p.completed_steps, step]
    await session.commit()
    await session.refresh(p)
    return to_out(p)


async def save_about(
    session: AsyncSession, p: Practitioner, data: DoctorAboutIn
) -> DoctorOnboardingOut:
    _ensure_editable(p)
    p.full_name = data.full_name.strip()
    p.gender = data.gender
    p.languages = [lang.strip() for lang in data.languages if lang.strip()]
    return await _save(session, p, "about")


async def save_specialty(
    session: AsyncSession, p: Practitioner, data: SpecialtyIn
) -> DoctorOnboardingOut:
    _ensure_editable(p)
    p.specialty = data.specialty
    p.sub_specialty = data.sub_specialty
    p.qualifications = data.qualifications.strip()
    p.years_experience = data.years_experience
    return await _save(session, p, "specialty")


async def save_registration(
    session: AsyncSession, p: Practitioner, data: RegistrationIn
) -> DoctorOnboardingOut:
    _ensure_editable(p)
    doc = await session.get(Document, data.certificate_document_id)
    if doc is None or doc.owner_user_id != p.user_id or doc.kind != "registration_certificate":
        raise AppError("Upload your registration certificate first.", code="certificate_missing")
    p.registration_number = data.registration_number.strip()
    p.registration_council = data.registration_council.strip()
    p.certificate_document_id = doc.id
    return await _save(session, p, "registration")


async def save_practice(
    session: AsyncSession, p: Practitioner, data: PracticeIn
) -> DoctorOnboardingOut:
    _ensure_editable(p)
    p.hospital = data.hospital.strip()
    p.department = data.department.strip()
    p.consultation_types = list(dict.fromkeys(data.consultation_types))
    return await _save(session, p, "practice")


async def save_availability(
    session: AsyncSession, p: Practitioner, data: AvailabilityIn
) -> DoctorOnboardingOut:
    _ensure_editable(p)
    p.weekly_hours = [h.model_dump() for h in data.weekly_hours]
    p.slot_minutes = data.slot_minutes
    return await _save(session, p, "availability")


async def submit(session: AsyncSession, p: Practitioner) -> DoctorOnboardingOut:
    _ensure_editable(p)
    missing = [s for s in DOCTOR_STEPS if s not in p.completed_steps]
    if missing:
        raise AppError(
            "Some steps aren't finished yet.",
            code="onboarding_incomplete",
            details={"missing": missing},
        )
    p.verification_status = VerificationStatus.PENDING
    p.rejection_reason = None
    p.submitted_at = datetime.now(UTC)
    await session.commit()
    await session.refresh(p)
    return to_out(p)


# --- Admin review -----------------------------------------------------------------------


def _review_out(p: Practitioner, email: str) -> DoctorReviewOut:
    return DoctorReviewOut(
        id=p.id,
        email=email,
        full_name=p.full_name,
        gender=p.gender,
        languages=p.languages or [],
        specialty=p.specialty,
        sub_specialty=p.sub_specialty,
        qualifications=p.qualifications,
        years_experience=p.years_experience,
        registration_number=p.registration_number,
        registration_council=p.registration_council,
        certificate_document_id=p.certificate_document_id,
        hospital=p.hospital,
        department=p.department,
        consultation_types=p.consultation_types or [],
        verification_status=p.verification_status,
        rejection_reason=p.rejection_reason,
        submitted_at=p.submitted_at,
        verified_at=p.verified_at,
    )


async def list_for_review(session: AsyncSession, status: str) -> list[DoctorReviewOut]:
    # Waiting doctors oldest first (first come, first served); decided ones newest first.
    order = (
        Practitioner.submitted_at.asc().nulls_last()
        if status == VerificationStatus.PENDING
        else Practitioner.verified_at.desc().nulls_last()
    )
    rows = await session.execute(
        select(Practitioner, User.email)
        .join(User, User.id == Practitioner.user_id)
        .where(Practitioner.verification_status == status)
        .order_by(order)
    )
    return [_review_out(p, email) for p, email in rows.all()]


async def _pending(session: AsyncSession, practitioner_id: uuid.UUID) -> tuple[Practitioner, User]:
    p = await session.get(Practitioner, practitioner_id)
    if p is None:
        raise NotFoundError("Doctor not found.")
    if p.verification_status != VerificationStatus.PENDING:
        raise ConflictError("This doctor isn't waiting for review.", code="not_pending")
    user = await session.get(User, p.user_id)
    assert user is not None
    return p, user


async def approve(
    session: AsyncSession, admin: User, practitioner_id: uuid.UUID
) -> DoctorReviewOut:
    p, user = await _pending(session, practitioner_id)
    p.verification_status = VerificationStatus.APPROVED
    p.verified_at = datetime.now(UTC)
    p.verified_by = admin.id
    await session.commit()
    queue_doctor_approved_email(user.email, p.full_name or "Doctor")
    return await list_one(session, p.id)


async def reject(
    session: AsyncSession, admin: User, practitioner_id: uuid.UUID, reason: str
) -> DoctorReviewOut:
    p, user = await _pending(session, practitioner_id)
    p.verification_status = VerificationStatus.REJECTED
    p.rejection_reason = reason.strip()
    p.verified_at = datetime.now(UTC)
    p.verified_by = admin.id
    await session.commit()
    queue_doctor_rejected_email(user.email, p.full_name or "Doctor", p.rejection_reason)
    return await list_one(session, p.id)


async def list_one(session: AsyncSession, practitioner_id: uuid.UUID) -> DoctorReviewOut:
    p = await session.get(Practitioner, practitioner_id)
    assert p is not None
    await session.refresh(p)
    user = await session.get(User, p.user_id)
    assert user is not None
    return _review_out(p, user.email)


async def update_schedule(
    session: AsyncSession, p: Practitioner, data: AvailabilityIn
) -> DoctorOnboardingOut:
    """Hours and slot length, for approved doctors too. Visits already booked stay."""
    p.weekly_hours = [h.model_dump() for h in data.weekly_hours]
    p.slot_minutes = data.slot_minutes
    await session.commit()
    return to_out(p)


async def update_visit_types(
    session: AsyncSession, p: Practitioner, types: list[str]
) -> DoctorOnboardingOut:
    p.consultation_types = list(dict.fromkeys(types))
    await session.commit()
    return to_out(p)
