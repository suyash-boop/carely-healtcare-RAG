"""What the doctor copilot keeps: patient summaries, prescription checks, drafts, and
escalations from patients' chats. Each stores what it was built from, for review."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamps, UUIDPrimaryKey


def _fk(table: str, *, nullable: bool = False, ondelete: str = "CASCADE") -> Mapped[uuid.UUID]:
    return mapped_column(
        UUID(as_uuid=True),
        ForeignKey(f"{table}.id", ondelete=ondelete),
        index=True,
        nullable=nullable,
    )


class EscalationKind:
    EMERGENCY = "emergency"  # the red-flag rules fired
    UNANSWERED = "unanswered"  # the assistant couldn't answer reliably
    ASKED_DOCTOR = "asked_doctor"  # the patient asked to speak to a doctor


class Escalation(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "escalations"

    patient_id: Mapped[uuid.UUID] = _fk("patients")
    # The doctor it went to: the one the patient last saw, or has booked.
    practitioner_id: Mapped[uuid.UUID | None] = _fk(
        "practitioners", nullable=True, ondelete="SET NULL"
    )
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    status: Mapped[str] = mapped_column(String(10), default="open", nullable=False, index=True)
    chat_session_id: Mapped[uuid.UUID | None] = _fk(
        "chat_sessions", nullable=True, ondelete="SET NULL"
    )
    chat_message_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    # The patient's words, so the queue can show what it's about.
    excerpt: Mapped[str] = mapped_column(String(400), nullable=False)
    detail: Mapped[str | None] = mapped_column(String(200))  # e.g. the emergency's title
    handled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    handled_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )


class CopilotSummary(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "copilot_summaries"

    patient_id: Mapped[uuid.UUID] = _fk("patients")
    practitioner_id: Mapped[uuid.UUID | None] = _fk(
        "practitioners", nullable=True, ondelete="SET NULL"
    )
    # Fingerprint of the records it was made from: a different one means it's out of date.
    records_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    model: Mapped[str] = mapped_column(String(60), nullable=False)
    headline: Mapped[str] = mapped_column(String(300), nullable=False)
    sections: Mapped[list[dict]] = mapped_column(JSONB, default=list, nullable=False)
    watch_outs: Mapped[list[dict]] = mapped_column(JSONB, default=list, nullable=False)
    sources: Mapped[list[dict]] = mapped_column(JSONB, default=list, nullable=False)
    removed: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    cost_usd: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)


class PrescriptionCheck(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "prescription_checks"

    patient_id: Mapped[uuid.UUID] = _fk("patients")
    practitioner_id: Mapped[uuid.UUID] = _fk("practitioners")
    encounter_id: Mapped[uuid.UUID | None] = _fk("encounters", nullable=True)
    # Fingerprint of the draft's medicines: signing a different list needs a new check.
    items_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    items: Mapped[list[dict]] = mapped_column(JSONB, default=list, nullable=False)
    warnings: Mapped[list[dict]] = mapped_column(JSONB, default=list, nullable=False)
    sources: Mapped[list[dict]] = mapped_column(JSONB, default=list, nullable=False)
    model: Mapped[str | None] = mapped_column(String(60))


class DraftKind:
    VISIT = "visit_summary"
    HANDOVER = "handover"
    REPLY = "reply"


class CopilotDraft(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "copilot_drafts"

    practitioner_id: Mapped[uuid.UUID] = _fk("practitioners")
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    patient_id: Mapped[uuid.UUID | None] = _fk("patients", nullable=True)
    encounter_id: Mapped[uuid.UUID | None] = _fk("encounters", nullable=True)
    thread_id: Mapped[uuid.UUID | None] = _fk("message_threads", nullable=True)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    fields: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    sources: Mapped[list[dict]] = mapped_column(JSONB, default=list, nullable=False)
    model: Mapped[str | None] = mapped_column(String(60))
