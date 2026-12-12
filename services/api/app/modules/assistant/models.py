"""The care assistant's conversations.

A message from the assistant keeps everything needed to show and audit it: the answer,
which sources it cited, what the verifier said, medicine cards, and any action it proposed
(a booking waits here until the patient confirms it).
"""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamps, UUIDPrimaryKey


class ChatSession(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "chat_sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    patient_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str | None] = mapped_column(String(120))
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)


class MessageKind:
    TEXT = "text"  # a user message
    ANSWER = "answer"  # verified answer with sources
    ABSTAIN = "abstain"  # couldn't answer reliably
    EMERGENCY = "emergency"
    BOOKING = "booking"  # a proposed visit, waiting for confirmation
    INFO = "info"  # greetings, help, out-of-scope replies


class ChatMessage(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "chat_messages"

    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("chat_sessions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    role: Mapped[str] = mapped_column(String(10), nullable=False)  # user, assistant
    kind: Mapped[str] = mapped_column(String(20), default=MessageKind.TEXT, nullable=False)
    content: Mapped[str] = mapped_column(Text, default="", nullable=False)
    # Assistant replies: route, citations, personalisation note, medicine cards, emergency
    # steps, proposed action and its state.
    meta: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    model: Mapped[str | None] = mapped_column(String(60))
    latency_ms: Mapped[int | None] = mapped_column(Integer)


class AnswerSource(UUIDPrimaryKey, Timestamps, Base):
    """A passage or patient record the answer was given, numbered as it was shown to Claude."""

    __tablename__ = "answer_sources"

    message_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("chat_messages.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    label: Mapped[str] = mapped_column(String(10), nullable=False)  # S1, R2
    kind: Mapped[str] = mapped_column(String(20), nullable=False)  # passage, record
    cited: Mapped[bool] = mapped_column(default=False, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    heading: Mapped[str | None] = mapped_column(String(400))
    collection: Mapped[str | None] = mapped_column(String(40))
    text: Mapped[str] = mapped_column(Text, nullable=False)
    chunk_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    document_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    score: Mapped[float | None] = mapped_column(Float)


class VerifierResult(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "verifier_results"

    message_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("chat_messages.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    attempt: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    verdict: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # supported, partly, unsupported
    unsupported: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    concerns: Mapped[list[dict]] = mapped_column(JSONB, default=list, nullable=False)
    red_flag: Mapped[bool] = mapped_column(default=False, nullable=False)
    model: Mapped[str | None] = mapped_column(String(60))
    latency_ms: Mapped[int | None] = mapped_column(Integer)


class Feedback(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "assistant_feedback"

    message_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("chat_messages.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    helpful: Mapped[bool] = mapped_column(nullable=False)
    note: Mapped[str | None] = mapped_column(String(500))


class LlmUsage(UUIDPrimaryKey, Timestamps, Base):
    """Tokens and estimated cost per Claude call, so spending is visible and can be capped."""

    __tablename__ = "llm_usage"

    message_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chat_messages.id", ondelete="SET NULL"), index=True
    )
    step: Mapped[str] = mapped_column(String(20), nullable=False)  # route, answer, verify
    # assistant (patients' chat) or copilot (doctors' tools): each has its own daily cap.
    feature: Mapped[str] = mapped_column(
        String(20), default="assistant", server_default="assistant", nullable=False, index=True
    )
    model: Mapped[str] = mapped_column(String(60), nullable=False)
    input_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    cache_read_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    cost_usd: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)


class ChatAttachment(UUIDPrimaryKey, Timestamps, Base):
    """A photo a patient attached to a message (a medicine strip, a report, a rash).
    Stored privately; shown through short-lived links."""

    __tablename__ = "chat_attachments"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    # Set when the message is sent; unsent uploads have none.
    message_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chat_messages.id", ondelete="CASCADE"), index=True
    )
    content_type: Mapped[str] = mapped_column(String(40), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    storage_key: Mapped[str] = mapped_column(String(200), nullable=False)
