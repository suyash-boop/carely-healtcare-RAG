from typing import Annotated

from fastapi import APIRouter, Depends

from app.modules.identity.deps import DbSession, require_role
from app.modules.identity.models import User
from app.modules.patients import service
from app.modules.patients.models import Patient
from app.modules.patients.schemas import (
    AboutIn,
    AllergiesIn,
    BodyIn,
    ConsentIn,
    EmergencyContactIn,
    HistoryIn,
    LifestyleIn,
    MedicinesIn,
    PatientOnboardingOut,
)

router = APIRouter(prefix="/patient/onboarding", tags=["patient onboarding"])

PatientUser = Annotated[User, Depends(require_role("patient"))]


async def _patient(user: PatientUser, session: DbSession) -> Patient:
    return await service.get_or_create_patient(session, user.id)


PatientRow = Annotated[Patient, Depends(_patient)]


@router.get("", response_model=PatientOnboardingOut, name="get_patient_onboarding")
async def get_onboarding(patient: PatientRow) -> PatientOnboardingOut:
    return service.to_out(patient)


@router.put("/about", response_model=PatientOnboardingOut, name="save_patient_about")
async def about(body: AboutIn, patient: PatientRow, session: DbSession) -> PatientOnboardingOut:
    return await service.save_about(session, patient, body)


@router.put("/body", response_model=PatientOnboardingOut, name="save_patient_body")
async def body_(body: BodyIn, patient: PatientRow, session: DbSession) -> PatientOnboardingOut:
    return await service.save_body(session, patient, body)


@router.put("/history", response_model=PatientOnboardingOut, name="save_patient_history")
async def history(body: HistoryIn, patient: PatientRow, session: DbSession) -> PatientOnboardingOut:
    return await service.save_history(session, patient, body)


@router.put("/allergies", response_model=PatientOnboardingOut, name="save_patient_allergies")
async def allergies(
    body: AllergiesIn, patient: PatientRow, session: DbSession
) -> PatientOnboardingOut:
    return await service.save_allergies(session, patient, body)


@router.put("/medicines", response_model=PatientOnboardingOut, name="save_patient_medicines")
async def medicines(
    body: MedicinesIn, patient: PatientRow, session: DbSession
) -> PatientOnboardingOut:
    return await service.save_medicines(session, patient, body)


@router.put("/lifestyle", response_model=PatientOnboardingOut, name="save_patient_lifestyle")
async def lifestyle(
    body: LifestyleIn, patient: PatientRow, session: DbSession
) -> PatientOnboardingOut:
    return await service.save_lifestyle(session, patient, body)


@router.put(
    "/emergency-contact", response_model=PatientOnboardingOut, name="save_patient_emergency_contact"
)
async def emergency_contact(
    body: EmergencyContactIn, patient: PatientRow, session: DbSession
) -> PatientOnboardingOut:
    return await service.save_emergency_contact(session, patient, body)


@router.put("/consent", response_model=PatientOnboardingOut, name="save_patient_consent")
async def consent(body: ConsentIn, patient: PatientRow, session: DbSession) -> PatientOnboardingOut:
    return await service.save_consent(session, patient, body)


@router.post(
    "/skip/{step}",
    response_model=PatientOnboardingOut,
    name="skip_patient_step",
    summary="Skip an optional step (history, lifestyle, emergency_contact)",
)
async def skip(step: str, patient: PatientRow, session: DbSession) -> PatientOnboardingOut:
    return await service.skip_step(session, patient, step)


@router.post("/complete", response_model=PatientOnboardingOut, name="complete_patient_onboarding")
async def complete(patient: PatientRow, session: DbSession) -> PatientOnboardingOut:
    return await service.complete(session, patient)
