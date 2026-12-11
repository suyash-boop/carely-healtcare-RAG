import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.modules.clinical.schemas import PatientBrief, PrescriptionItemIn


class SourceRef(BaseModel):
    label: str
    title: str
    text: str


class PointOut(BaseModel):
    text: str
    cites: list[str]


class SectionOut(BaseModel):
    title: str
    points: list[PointOut]


class SummaryOut(BaseModel):
    id: uuid.UUID
    headline: str
    sections: list[SectionOut]
    watch_outs: list[PointOut]
    sources: list[SourceRef]
    # Points the checker couldn't tie to the records, and took out.
    removed: int
    model: str
    created_at: datetime
    created_label: str
    # The records changed since it was made.
    stale: bool


class CopilotStatus(BaseModel):
    """Whether the copilot can help with this patient, and why not."""

    available: bool
    reason: str | None
    code: Literal["ok", "no_key", "limit", "no_consent"]


class PatientSummaryState(BaseModel):
    status: CopilotStatus
    summary: SummaryOut | None


class RxCheckIn(BaseModel):
    items: list[PrescriptionItemIn] = Field(min_length=1, max_length=15)


class RxWarningOut(BaseModel):
    severity: Literal["serious", "caution"]
    kind: str
    medicines: list[str]
    message: str
    cites: list[str]


class RxCheckOut(BaseModel):
    id: uuid.UUID
    warnings: list[RxWarningOut]
    sources: list[SourceRef]
    serious: bool


class VisitDraftOut(BaseModel):
    id: uuid.UUID
    diagnosis: str | None
    advice: str
    summary: str


class TextDraftOut(BaseModel):
    id: uuid.UUID
    kind: Literal["handover", "reply"]
    text: str
    sources: list[SourceRef]


class EscalationOut(BaseModel):
    id: uuid.UUID
    kind: Literal["emergency", "unanswered", "asked_doctor"]
    status: Literal["open", "handled"]
    excerpt: str
    detail: str | None
    created_at: datetime
    when_label: str
    patient: PatientBrief
    thread_id: uuid.UUID | None


class ChatLine(BaseModel):
    role: Literal["user", "assistant"]
    kind: str
    text: str
    when_label: str


class EscalationDetail(BaseModel):
    escalation: EscalationOut
    # The patient's chat with the assistant around the escalation (consent permitting).
    transcript: list[ChatLine]
    transcript_hidden: bool
