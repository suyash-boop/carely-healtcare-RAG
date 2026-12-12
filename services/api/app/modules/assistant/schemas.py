import uuid
from datetime import datetime

from pydantic import BaseModel, Field, model_validator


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
    # Photos the patient attached (kind "photo"): a short-lived link to show it. Library
    # passages whose document has a picture: the picture's public path, with its credit.
    image_url: str | None = None
    image_alt: str | None = None
    image_credit: str | None = None
    image_source_url: str | None = None


class AttachmentOut(BaseModel):
    id: uuid.UUID
    url: str
    content_type: str


class ChatMessageOut(BaseModel):
    id: uuid.UUID
    role: str
    kind: str
    content: str
    meta: dict
    created_at: datetime
    sources: list[SourceOut]
    helpful: bool | None
    attachments: list[AttachmentOut] = []


class SendIn(BaseModel):
    text: str = Field(default="", max_length=2000)
    # Photos uploaded with POST /assistant/attachments, sent with this message.
    attachment_ids: list[uuid.UUID] = Field(default_factory=list, max_length=3)
    # Set when the message was spoken: the language speech recognition heard.
    language: str | None = Field(default=None, max_length=5)
    voice: bool = False

    @model_validator(mode="after")
    def _something(self) -> "SendIn":
        if not self.text.strip() and not self.attachment_ids:
            raise ValueError("Write a message or attach a photo.")
        return self


class TranscriptOut(BaseModel):
    text: str
    language: str | None


class FeedbackIn(BaseModel):
    helpful: bool
    note: str | None = Field(default=None, max_length=500)


class AssistantStatus(BaseModel):
    available: bool
    reason: str | None
    consented: bool
    # Speaking questions and hearing answers (needs Sarvam, with credit left).
    voice: bool = False
