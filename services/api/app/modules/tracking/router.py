import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.modules.identity.deps import DbSession, require_role
from app.modules.identity.models import User
from app.modules.patients.models import Patient
from app.modules.patients.service import get_or_create_patient
from app.modules.tracking import service
from app.modules.tracking.schemas import HomeOut, MedicineToday, ReadingIn, ReadingOut

router = APIRouter(prefix="/patient", tags=["patient home"])

PatientUser = Annotated[User, Depends(require_role("patient"))]


async def _patient(user: PatientUser, session: DbSession) -> Patient:
    return await get_or_create_patient(session, user.id)


PatientRow = Annotated[Patient, Depends(_patient)]


@router.get(
    "/home",
    response_model=HomeOut,
    name="get_patient_home",
    summary="Everything the home screen shows",
)
async def home(patient: PatientRow, session: DbSession) -> HomeOut:
    return await service.home(session, patient)


@router.post(
    "/readings",
    response_model=ReadingOut,
    status_code=status.HTTP_201_CREATED,
    name="add_reading",
    summary="Log a reading: heart rate, blood pressure, sugar, sleep or weight",
)
async def add_reading(body: ReadingIn, patient: PatientRow, session: DbSession) -> ReadingOut:
    return await service.add_reading(session, patient, body)


@router.get("/medicines/today", response_model=list[MedicineToday], name="get_medicines_today")
async def medicines_today(patient: PatientRow, session: DbSession) -> list[MedicineToday]:
    return await service.medicines_today(session, patient)


@router.post(
    "/medicines/{medication_id}/doses",
    response_model=list[MedicineToday],
    name="take_dose",
    summary="Mark the next dose of this medicine as taken today",
)
async def take_dose(
    medication_id: uuid.UUID, patient: PatientRow, session: DbSession
) -> list[MedicineToday]:
    return await service.take_dose(session, patient, medication_id)


@router.delete(
    "/medicines/{medication_id}/doses/last",
    response_model=list[MedicineToday],
    name="undo_dose",
    summary="Undo today's last logged dose of this medicine",
)
async def undo_dose(
    medication_id: uuid.UUID, patient: PatientRow, session: DbSession
) -> list[MedicineToday]:
    return await service.undo_dose(session, patient, medication_id)
