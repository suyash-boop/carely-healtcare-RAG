import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from app.modules.clinical.service import doctor_for
from app.modules.copilot import service
from app.modules.copilot.schemas import (
    CopilotStatus,
    EscalationDetail,
    EscalationOut,
    PatientSummaryState,
    RxCheckIn,
    RxCheckOut,
    SummaryOut,
    TextDraftOut,
    VisitDraftOut,
)
from app.modules.identity.deps import DbSession, require_role
from app.modules.identity.models import User
from app.modules.messaging import service as messaging

router = APIRouter(prefix="/copilot", tags=["copilot"])

DoctorUser = Annotated[User, Depends(require_role("doctor"))]


class CopilotUsage(BaseModel):
    """The hospital's copilot spending today (shared by all doctors) and its cap."""

    today_usd: float
    daily_budget_usd: float


@router.get("/usage", response_model=CopilotUsage)
async def usage(user: DoctorUser, session: DbSession) -> CopilotUsage:
    from app.core.config import get_settings
    from app.modules.assistant.service import spent_today

    await doctor_for(session, user)
    return CopilotUsage(
        today_usd=round(await spent_today(session, "copilot"), 4),
        daily_budget_usd=get_settings().copilot_daily_budget_usd,
    )


class Inbox(BaseModel):
    status: CopilotStatus
    escalations: list[EscalationOut]
    unread_threads: int


@router.get("/inbox", response_model=Inbox)
async def inbox(user: DoctorUser, session: DbSession) -> Inbox:
    """Open alerts from patients' chats and unread messages, for the doctor's queue."""
    await doctor_for(session, user)
    return Inbox(
        status=await service.status_for(session, None),
        escalations=await service.list_escalations(session, user),
        unread_threads=await messaging.unread_count(session, user),
    )


@router.get("/patients/{patient_id}/summary", response_model=PatientSummaryState)
async def summary(
    patient_id: uuid.UUID, user: DoctorUser, session: DbSession
) -> PatientSummaryState:
    return await service.summary_state(session, user, patient_id)


@router.post("/patients/{patient_id}/summary", response_model=SummaryOut)
async def make_summary(patient_id: uuid.UUID, user: DoctorUser, session: DbSession) -> SummaryOut:
    """Writes (or returns the up-to-date) cited summary of the patient's records."""
    return await service.make_summary(session, user, patient_id)


@router.post("/encounters/{encounter_id}/prescription-check", response_model=RxCheckOut)
async def check_prescription(
    encounter_id: uuid.UUID, data: RxCheckIn, user: DoctorUser, session: DbSession
) -> RxCheckOut:
    return await service.check_prescription(session, user, encounter_id, data)


@router.post("/encounters/{encounter_id}/visit-draft", response_model=VisitDraftOut)
async def visit_draft(
    encounter_id: uuid.UUID, user: DoctorUser, session: DbSession
) -> VisitDraftOut:
    return await service.draft_visit(session, user, encounter_id)


@router.post("/handover", response_model=TextDraftOut)
async def handover(user: DoctorUser, session: DbSession) -> TextDraftOut:
    return await service.draft_handover(session, user)


@router.post("/threads/{thread_id}/reply-draft", response_model=TextDraftOut)
async def reply_draft(thread_id: uuid.UUID, user: DoctorUser, session: DbSession) -> TextDraftOut:
    return await service.draft_reply(session, user, thread_id)


@router.get("/escalations", response_model=list[EscalationOut])
async def escalations(
    user: DoctorUser, session: DbSession, include_handled: Annotated[bool, Query()] = False
) -> list[EscalationOut]:
    return await service.list_escalations(session, user, open_only=not include_handled)


@router.get("/escalations/{escalation_id}", response_model=EscalationDetail)
async def escalation(
    escalation_id: uuid.UUID, user: DoctorUser, session: DbSession
) -> EscalationDetail:
    return await service.escalation_detail(session, user, escalation_id)


@router.post("/escalations/{escalation_id}/handle", response_model=EscalationOut)
async def handle(escalation_id: uuid.UUID, user: DoctorUser, session: DbSession) -> EscalationOut:
    return await service.handle_escalation(session, user, escalation_id)
