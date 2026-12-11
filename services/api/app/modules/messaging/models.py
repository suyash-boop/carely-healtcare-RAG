"""Messages between a patient and a doctor in their care: one thread per pair."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamps, UUIDPrimaryKey


class MessageThread(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "message_threads"
    __table_args__ = (UniqueConstraint("patient_id", "practitioner_id"),)

    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), index=True
    )
    practitioner_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("practitioners.id", ondelete="CASCADE"), index=True
    )
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    last_preview: Mapped[str | None] = mapped_column(String(160))
    last_sender: Mapped[str | None] = mapped_column(String(10))
    # Each side's "read up to" time: anything newer from the other side is unread.
    patient_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    doctor_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ThreadMessage(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "thread_messages"

    thread_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("message_threads.id", ondelete="CASCADE"), index=True
    )
    sender: Mapped[str] = mapped_column(String(10), nullable=False)  # patient, doctor
    sender_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    body: Mapped[str] = mapped_column(Text, nullable=False)
    # Set when the doctor started from a copilot draft (kept for the audit trail).
    draft_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
