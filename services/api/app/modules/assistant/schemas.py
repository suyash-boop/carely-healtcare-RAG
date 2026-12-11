import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class ChatSessionOut(BaseModel):
    id: uuid.UUID
    title: str | None
    created_at: datetime
    last_message_at: datetime | None


class SourceOut(BaseModel):
    label: str
    kind: str
    title: str
    heading: str | None
    collection: str | None
    text: str
    cited: bool


class ChatMessageOut(BaseModel):
    id: uuid.UUID
    role: str
    kind: str
    content: str
    meta: dict
    created_at: datetime
    sources: list[SourceOut]
    helpful: bool | None


class SendIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class FeedbackIn(BaseModel):
    helpful: bool
    note: str | None = Field(default=None, max_length=500)


class AssistantStatus(BaseModel):
    available: bool
    reason: str | None
    consented: bool
