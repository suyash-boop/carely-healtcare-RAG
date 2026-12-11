import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.modules.identity.deps import CurrentUser, DbSession, require_role
from app.modules.identity.models import User
from app.modules.practitioners import service
from app.modules.practitioners.models import Practitioner
from app.modules.practitioners.schemas import (
    SPECIALTIES,
    AvailabilityIn,
    DoctorAboutIn,
    DoctorOnboardingOut,
    DoctorReviewOut,
    PracticeIn,
    RegistrationIn,
    RejectIn,
    Specialty,
    SpecialtyIn,
)

router = APIRouter(tags=["doctor onboarding"])
admin_router = APIRouter(prefix="/admin/doctors", tags=["admin"])

DoctorUser = Annotated[User, Depends(require_role("doctor"))]
AdminUser = Annotated[User, Depends(require_role("admin"))]


async def _practitioner(user: DoctorUser, session: DbSession) -> Practitioner:
    return await service.get_or_create(session, user.id)


DoctorRow = Annotated[Practitioner, Depends(_practitioner)]


@router.get("/doctor/specialties", response_model=list[Specialty], name="list_specialties")
async def specialties(_: CurrentUser) -> list[Specialty]:
    return [Specialty(**s) for s in SPECIALTIES]


@router.get("/doctor/onboarding", response_model=DoctorOnboardingOut, name="get_doctor_onboarding")
async def get_onboarding(p: DoctorRow) -> DoctorOnboardingOut:
    return service.to_out(p)


@router.put(
    "/doctor/onboarding/about", response_model=DoctorOnboardingOut, name="save_doctor_about"
)
async def about(body: DoctorAboutIn, p: DoctorRow, session: DbSession) -> DoctorOnboardingOut:
    return await service.save_about(session, p, body)


@router.put(
    "/doctor/onboarding/specialty", response_model=DoctorOnboardingOut, name="save_doctor_specialty"
)
async def specialty(body: SpecialtyIn, p: DoctorRow, session: DbSession) -> DoctorOnboardingOut:
    return await service.save_specialty(session, p, body)


@router.put(
    "/doctor/onboarding/registration",
    response_model=DoctorOnboardingOut,
    name="save_doctor_registration",
)
async def registration(
    body: RegistrationIn, p: DoctorRow, session: DbSession
) -> DoctorOnboardingOut:
    return await service.save_registration(session, p, body)


@router.put(
    "/doctor/onboarding/practice", response_model=DoctorOnboardingOut, name="save_doctor_practice"
)
async def practice(body: PracticeIn, p: DoctorRow, session: DbSession) -> DoctorOnboardingOut:
    return await service.save_practice(session, p, body)


@router.put(
    "/doctor/onboarding/availability",
    response_model=DoctorOnboardingOut,
    name="save_doctor_availability",
)
async def availability(
    body: AvailabilityIn, p: DoctorRow, session: DbSession
) -> DoctorOnboardingOut:
    return await service.save_availability(session, p, body)


class VisitTypesIn(BaseModel):
    consultation_types: list[Literal["in_person", "video"]] = Field(min_length=1, max_length=2)


@router.put("/doctor/profile/hours", response_model=DoctorOnboardingOut, name="update_doctor_hours")
async def update_hours(
    body: AvailabilityIn, p: DoctorRow, session: DbSession
) -> DoctorOnboardingOut:
    """Weekly hours and slot length, any time (verified doctors included)."""
    return await service.update_schedule(session, p, body)


@router.put(
    "/doctor/profile/visit-types", response_model=DoctorOnboardingOut, name="update_visit_types"
)
async def update_visit_types(
    body: VisitTypesIn, p: DoctorRow, session: DbSession
) -> DoctorOnboardingOut:
    return await service.update_visit_types(session, p, body.consultation_types)


@router.post(
    "/doctor/onboarding/submit",
    response_model=DoctorOnboardingOut,
    name="submit_doctor_onboarding",
    summary="Send details for verification",
)
async def submit(p: DoctorRow, session: DbSession) -> DoctorOnboardingOut:
    return await service.submit(session, p)


@admin_router.get("", response_model=list[DoctorReviewOut], name="list_doctors_for_review")
async def list_doctors(
    _: AdminUser,
    session: DbSession,
    status: Literal["pending", "approved", "rejected", "draft"] = "pending",
) -> list[DoctorReviewOut]:
    return await service.list_for_review(session, status)


@admin_router.post(
    "/{practitioner_id}/approve", response_model=DoctorReviewOut, name="approve_doctor"
)
async def approve(
    practitioner_id: uuid.UUID, admin: AdminUser, session: DbSession
) -> DoctorReviewOut:
    return await service.approve(session, admin, practitioner_id)


@admin_router.post(
    "/{practitioner_id}/reject", response_model=DoctorReviewOut, name="reject_doctor"
)
async def reject(
    practitioner_id: uuid.UUID, body: RejectIn, admin: AdminUser, session: DbSession
) -> DoctorReviewOut:
    return await service.reject(session, admin, practitioner_id, body.reason)
