import uuid
from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, status

from app.modules.identity.deps import CurrentUser, DbSession, require_role
from app.modules.identity.models import User
from app.modules.scheduling import service
from app.modules.scheduling.schemas import (
    AppointmentOut,
    BookIn,
    CancelIn,
    DoctorCard,
    RescheduleIn,
    SlotsOut,
)

router = APIRouter(tags=["appointments"])

PatientUser = Annotated[User, Depends(require_role("patient"))]


@router.get(
    "/doctors", response_model=list[DoctorCard], name="list_doctors", summary="Doctors you can book"
)
async def doctors(
    _: CurrentUser,
    session: DbSession,
    specialty: str | None = None,
    q: Annotated[str | None, Query(max_length=60)] = None,
) -> list[DoctorCard]:
    return await service.list_doctors(session, specialty, q)


@router.get("/doctors/{doctor_id}", response_model=DoctorCard, name="get_doctor")
async def doctor(doctor_id: uuid.UUID, _: CurrentUser, session: DbSession) -> DoctorCard:
    return await service.get_doctor(session, doctor_id)


@router.get(
    "/doctors/{doctor_id}/slots",
    response_model=SlotsOut,
    name="get_doctor_slots",
    summary="Free appointment times, day by day",
)
async def doctor_slots(
    doctor_id: uuid.UUID,
    _: CurrentUser,
    session: DbSession,
    start: date | None = None,
    days: Annotated[int, Query(ge=1, le=31)] = 14,
) -> SlotsOut:
    return await service.slots_out(session, doctor_id, start, days)


@router.post(
    "/appointments",
    response_model=AppointmentOut,
    status_code=status.HTTP_201_CREATED,
    name="book_appointment",
)
async def book(body: BookIn, user: PatientUser, session: DbSession) -> AppointmentOut:
    return await service.book(session, user, body)


@router.get("/appointments", response_model=list[AppointmentOut], name="list_appointments")
async def appointments(
    user: PatientUser, session: DbSession, scope: Literal["upcoming", "past"] = "upcoming"
) -> list[AppointmentOut]:
    return await service.list_for_patient(session, user, scope)


@router.get("/appointments/{appointment_id}", response_model=AppointmentOut, name="get_appointment")
async def appointment(
    appointment_id: uuid.UUID, user: PatientUser, session: DbSession
) -> AppointmentOut:
    return await service.get(session, user, appointment_id)


@router.post(
    "/appointments/{appointment_id}/reschedule",
    response_model=AppointmentOut,
    name="reschedule_appointment",
)
async def reschedule(
    appointment_id: uuid.UUID, body: RescheduleIn, user: PatientUser, session: DbSession
) -> AppointmentOut:
    return await service.reschedule(session, user, appointment_id, body.starts_at)


@router.post(
    "/appointments/{appointment_id}/cancel",
    response_model=AppointmentOut,
    name="cancel_appointment",
)
async def cancel(
    appointment_id: uuid.UUID, body: CancelIn, user: PatientUser, session: DbSession
) -> AppointmentOut:
    return await service.cancel(session, user, appointment_id, body.reason)
