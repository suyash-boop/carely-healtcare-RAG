"""Photos patients attach to the care assistant: a medicine strip, a prescription, a lab
report, a rash. Uploaded first, then sent with a message (up to three). The assistant's
models see them, and each one becomes a source the answer cites as [P1], [P2], ...

Photos stay in private storage and are shown through short-lived links."""

import asyncio
import base64
import io
import uuid
from dataclasses import dataclass

from fastapi import UploadFile
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import create_link_token
from app.core.storage import get_storage
from app.modules.assistant.models import ChatAttachment
from app.modules.audit.service import record
from app.modules.identity.models import User

# The image types Claude reads. Phones' HEIC photos are converted by the app's picker.
TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
# Claude takes up to 5 MB per image once base64-encoded (a third larger than the file).
MAX_BYTES = 3_600_000
MAX_PER_MESSAGE = 3


@dataclass
class Photo:
    label: str  # P1, P2, ...
    media_type: str
    data: str  # base64

    def block(self) -> dict:
        return {
            "type": "image",
            "source": {"type": "base64", "media_type": self.media_type, "data": self.data},
        }


def link(attachment_id: uuid.UUID, user_id: uuid.UUID) -> str:
    token = create_link_token("photo", attachment_id, user_id)
    return f"/assistant/attachments/{attachment_id}?token={token}"


async def upload(session: AsyncSession, user: User, file: UploadFile) -> ChatAttachment:
    content_type = (file.content_type or "").split(";")[0].lower()
    if content_type not in TYPES:
        raise AppError("Send a photo (JPEG, PNG or WebP).", code="unsupported_image")
    data = await file.read(MAX_BYTES + 1)
    if not data:
        raise AppError("That photo is empty.", code="empty_image")
    if len(data) > MAX_BYTES:
        raise AppError("That photo is too large. Try a smaller one.", code="image_too_large")
    att_id = uuid.uuid4()
    key = f"chat/{user.id}/{att_id}.{TYPES[content_type]}"
    await asyncio.to_thread(
        get_storage().put_object,
        get_settings().s3_bucket,
        key,
        io.BytesIO(data),
        len(data),
        content_type=content_type,
    )
    att = ChatAttachment(
        id=att_id,
        user_id=user.id,
        content_type=content_type,
        size_bytes=len(data),
        storage_key=key,
    )
    session.add(att)
    record(session, "assistant.photo_upload", actor_user_id=user.id, subject_id=att_id)
    await session.commit()
    return att


async def check(session: AsyncSession, user: User, ids: list[uuid.UUID]) -> None:
    """Before a message is sent: the photos exist, are this person's and unsent."""
    if not ids:
        return
    if len(set(ids)) > MAX_PER_MESSAGE:
        raise AppError(f"Send up to {MAX_PER_MESSAGE} photos at a time.", code="too_many_images")
    found = await session.scalar(
        select(func.count())
        .select_from(ChatAttachment)
        .where(
            ChatAttachment.id.in_(ids),
            ChatAttachment.user_id == user.id,
            ChatAttachment.message_id.is_(None),
        )
    )
    if found != len(set(ids)):
        raise AppError("A photo couldn't be found. Attach it again.", code="image_missing")


async def claim(
    session: AsyncSession, user: User, ids: list[uuid.UUID], message_id: uuid.UUID
) -> list[ChatAttachment]:
    """Attaches the user's unsent uploads to their message, in the order given."""
    if not ids:
        return []
    if len(ids) > MAX_PER_MESSAGE:
        raise AppError(f"Send up to {MAX_PER_MESSAGE} photos at a time.", code="too_many_images")
    rows = {
        a.id: a
        for a in (
            await session.scalars(
                select(ChatAttachment).where(
                    ChatAttachment.id.in_(ids),
                    ChatAttachment.user_id == user.id,
                    ChatAttachment.message_id.is_(None),
                )
            )
        ).all()
    }
    if len(rows) != len(set(ids)):
        raise AppError("A photo couldn't be found. Attach it again.", code="image_missing")
    out = [rows[i] for i in dict.fromkeys(ids)]
    for a in out:
        a.message_id = message_id
    return out


def _read(key: str) -> bytes:
    res = get_storage().get_object(get_settings().s3_bucket, key)
    try:
        return res.read()
    finally:
        res.close()
        res.release_conn()


async def load(attachments: list[ChatAttachment]) -> list[Photo]:
    out = []
    for i, a in enumerate(attachments, start=1):
        data = await asyncio.to_thread(_read, a.storage_key)
        out.append(Photo(f"P{i}", a.content_type, base64.b64encode(data).decode()))
    return out


def stream(att: ChatAttachment):  # type: ignore[no-untyped-def]
    res = get_storage().get_object(get_settings().s3_bucket, att.storage_key)
    try:
        yield from res.stream(64 * 1024)
    finally:
        res.close()
        res.release_conn()
