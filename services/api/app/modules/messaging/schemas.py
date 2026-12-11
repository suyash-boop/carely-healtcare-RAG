import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class ThreadOut(BaseModel):
    id: uuid.UUID
    patient_id: uuid.UUID
    practitioner_id: uuid.UUID
    # The other person, as the viewer sees them.
    other_name: str
    other_detail: str | None
    last_preview: str | None
    last_sender: Literal["patient", "doctor"] | None
    last_message_at: datetime | None
    last_label: str | None
    unread: bool


class MessageOut(BaseModel):
    id: uuid.UUID
    sender: Literal["patient", "doctor"]
    body: str
    created_at: datetime
    time_label: str
    mine: bool


class ThreadDetail(BaseModel):
    thread: ThreadOut
    messages: list[MessageOut]


class StartThreadIn(BaseModel):
    """Patients name a doctor; doctors name a patient."""

    practitioner_id: uuid.UUID | None = None
    patient_id: uuid.UUID | None = None


class SendIn(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
    draft_id: uuid.UUID | None = None


class Contact(BaseModel):
    """Someone the viewer may start a thread with."""

    id: uuid.UUID
    name: str
    detail: str | None
    thread_id: uuid.UUID | None


class UnreadCount(BaseModel):
    threads: int
