import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.modules.clinical import service
from app.modules.clinical.schemas import (
    DoctorSchedule,
    DoctorToday,
    DocumentBrief,
    EncounterNotesIn,
    EncounterOut,
    LabOrderIn,
    LabOrderOut,
    LabResultIn,
    LabTestOut,
    MedicineOnList,
    MyPatient,
    PatientChart,
    PrescriptionIn,
    PrescriptionOut,
    VisitSummary,
    VitalsIn,
)
from app.modules.identity.deps import DbSession, require_role
from app.modules.identity.models import User
from app.modules.patients.models import Patient
from app.modules.patients.service import get_or_create_patient

DoctorUser = Annotated[User, Depends(require_role("doctor"))]
PatientUser = Annotated[User, Depends(require_role("patient"))]
AdminUser = Annotated[User, Depends(require_role("admin"))]


async def _patient(user: PatientUser, session: DbSession) -> Patient:
    return await get_or_create_patient(session, user.id)


PatientRow = Annotated[Patient, Depends(_patient)]

doctor_router = APIRouter(prefix="/doctor", tags=["doctor"])
patient_router = APIRouter(prefix="/patient", tags=["patient records"])
lab_router = APIRouter(prefix="/admin/lab", tags=["lab"])


# --- Doctor -----------------------------------------------------------------------------


@doctor_router.get("/today", response_model=DoctorToday, name="get_doctor_today")
async def today(user: DoctorUser, session: DbSession) -> DoctorToday:
    """Today's visits, the rest of the week, and lab results waiting to be seen."""
    return await service.doctor_today(session, user)


@doctor_router.get("/schedule", response_model=DoctorSchedule, name="get_doctor_schedule")
async def schedule(
    user: DoctorUser,
    session: DbSession,
    start: date | None = None,
    days: Annotated[int, Query(ge=1, le=31)] = 7,
) -> DoctorSchedule:
    return await service.schedule(session, user, start, days)


@doctor_router.get("/patients", response_model=list[MyPatient], name="list_my_patients")
async def patients(
    user: DoctorUser,
    session: DbSession,
    q: Annotated[str | None, Query(max_length=80)] = None,
) -> list[MyPatient]:
    """Patients who have booked with this doctor."""
    return await service.my_patients(session, user, q)


@doctor_router.get("/patients/{patient_id}", response_model=PatientChart, name="get_patient_chart")
async def patient_chart(
    patient_id: uuid.UUID, user: DoctorUser, session: DbSession
) -> PatientChart:
    return await service.chart(session, user, patient_id)


@doctor_router.get("/lab-tests", response_model=list[LabTestOut], name="list_lab_tests")
async def lab_tests(_: DoctorUser) -> list[LabTestOut]:
    return service.lab_tests()


@doctor_router.post(
    "/appointments/{appointment_id}/start",
    response_model=EncounterOut,
    name="start_visit",
    summary="Start (or reopen) the visit for a booked appointment today",
)
async def start(appointment_id: uuid.UUID, user: DoctorUser, session: DbSession) -> EncounterOut:
    return await service.start_visit(session, user, appointment_id)


@doctor_router.get("/encounters/{encounter_id}", response_model=EncounterOut, name="get_visit")
async def encounter(encounter_id: uuid.UUID, user: DoctorUser, session: DbSession) -> EncounterOut:
    return await service.get_encounter(session, user, encounter_id)


@doctor_router.patch(
    "/encounters/{encounter_id}", response_model=EncounterOut, name="update_visit_notes"
)
async def notes(
    encounter_id: uuid.UUID, body: EncounterNotesIn, user: DoctorUser, session: DbSession
) -> EncounterOut:
    return await service.update_notes(session, user, encounter_id, body)


@doctor_router.post(
    "/encounters/{encounter_id}/vitals", response_model=EncounterOut, name="record_vitals"
)
async def vitals(
    encounter_id: uuid.UUID, body: VitalsIn, user: DoctorUser, session: DbSession
) -> EncounterOut:
    return await service.add_vitals(session, user, encounter_id, body)


@doctor_router.post(
    "/encounters/{encounter_id}/prescriptions",
    response_model=EncounterOut,
    status_code=status.HTTP_201_CREATED,
    name="sign_prescription",
)
async def prescribe(
    encounter_id: uuid.UUID, body: PrescriptionIn, user: DoctorUser, session: DbSession
) -> EncounterOut:
    return await service.prescribe(session, user, encounter_id, body)


@doctor_router.post(
    "/encounters/{encounter_id}/lab-orders",
    response_model=EncounterOut,
    status_code=status.HTTP_201_CREATED,
    name="order_lab_tests",
)
async def order_labs(
    encounter_id: uuid.UUID, body: LabOrderIn, user: DoctorUser, session: DbSession
) -> EncounterOut:
    return await service.order_labs(session, user, encounter_id, body)


@doctor_router.post(
    "/lab-orders/{order_id}/cancel", status_code=status.HTTP_204_NO_CONTENT, name="cancel_lab_test"
)
async def cancel_lab(order_id: uuid.UUID, user: DoctorUser, session: DbSession) -> Response:
    await service.cancel_lab_order(session, user, order_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@doctor_router.post(
    "/encounters/{encounter_id}/finish", response_model=EncounterOut, name="finish_visit"
)
async def finish(encounter_id: uuid.UUID, user: DoctorUser, session: DbSession) -> EncounterOut:
    return await service.finish(session, user, encounter_id)


@doctor_router.post(
    "/lab-orders/{order_id}/result", response_model=LabOrderOut, name="record_lab_result"
)
async def record_result(
    order_id: uuid.UUID, body: LabResultIn, user: DoctorUser, session: DbSession
) -> LabOrderOut:
    return await service.record_result(session, user, order_id, body)


@doctor_router.post(
    "/lab-results/{result_id}/review",
    status_code=status.HTTP_204_NO_CONTENT,
    name="mark_result_seen",
)
async def review(result_id: uuid.UUID, user: DoctorUser, session: DbSession) -> Response:
    await service.review_result(session, user, result_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Patient ----------------------------------------------------------------------------


@patient_router.get("/medicines", response_model=list[MedicineOnList], name="list_my_medicines")
async def my_medicines(patient: PatientRow, session: DbSession) -> list[MedicineOnList]:
    return await service.my_medicines(session, patient)


@patient_router.get(
    "/prescriptions", response_model=list[PrescriptionOut], name="list_my_prescriptions"
)
async def my_prescriptions(patient: PatientRow, session: DbSession) -> list[PrescriptionOut]:
    return await service.my_prescriptions(session, patient)


@patient_router.get("/labs", response_model=list[LabOrderOut], name="list_my_lab_tests")
async def my_labs(patient: PatientRow, session: DbSession) -> list[LabOrderOut]:
    return await service.my_labs(session, patient)


@patient_router.get("/reports", response_model=list[DocumentBrief], name="list_my_reports")
async def my_reports(patient: PatientRow, session: DbSession) -> list[DocumentBrief]:
    return await service.my_reports(session, patient)


@patient_router.get(
    "/visits/{appointment_id}/summary", response_model=VisitSummary, name="get_visit_summary"
)
async def summary(
    appointment_id: uuid.UUID, patient: PatientRow, session: DbSession
) -> VisitSummary:
    return await service.visit_summary(session, patient, appointment_id)


# --- Lab (an admin account stands in for lab staff for now) -----------------------------


@lab_router.get("/orders", response_model=list[LabOrderOut], name="list_pending_lab_tests")
async def pending(_: AdminUser, session: DbSession) -> list[LabOrderOut]:
    return await service.pending_lab_orders(session)


@lab_router.post("/orders/{order_id}/result", response_model=LabOrderOut, name="lab_records_result")
async def lab_result(
    order_id: uuid.UUID, body: LabResultIn, user: AdminUser, session: DbSession
) -> LabOrderOut:
    return await service.lab_records_result(session, user, order_id, body)
