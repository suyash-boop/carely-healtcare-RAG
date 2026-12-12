"""Voice for the care assistant: a spoken question becomes text (in any of the supported
languages), and a reply can be read aloud in the language it was written in.

Read-aloud audio is stored the first time, so playing an answer again costs nothing."""

import asyncio
import io
import re
import uuid

from fastapi import UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import create_link_token
from app.core.storage import get_storage
from app.modules.assistant.models import ChatMessage, MessageKind
from app.modules.identity.models import User
from app.modules.voice import sarvam

AUDIO_TYPES = {
    "audio/webm",
    "video/webm",
    "audio/ogg",
    "audio/mp4",
    "audio/m4a",
    "audio/x-m4a",
    "audio/aac",
    "audio/mpeg",
    "audio/mp3",
    "audio/wav",
    "audio/x-wav",
}
MAX_AUDIO_BYTES = 3 * 1024 * 1024


class VoiceUnavailable(AppError):
    status_code = 503
    code = "voice_unavailable"


async def transcribe(
    file: UploadFile, duration_ms: int, language: str | None
) -> tuple[str, str | None]:
    content_type = (file.content_type or "").split(";")[0].lower()
    if content_type not in AUDIO_TYPES:
        raise AppError("That recording format isn't supported.", code="unsupported_audio")
    data = await file.read(MAX_AUDIO_BYTES + 1)
    if not data:
        raise AppError("The recording is empty.", code="empty_audio")
    if len(data) > MAX_AUDIO_BYTES:
        raise AppError(
            "The recording is too long. Keep it under 30 seconds.", code="audio_too_long"
        )
    if duration_ms > get_settings().voice_max_seconds * 1000 + 1500:
        raise AppError(
            "The recording is too long. Keep it under 30 seconds.", code="audio_too_long"
        )
    try:
        text, lang = await sarvam.transcribe(
            data, file.filename or "question.webm", content_type, duration_ms / 1000, language
        )
    except sarvam.SarvamUnavailable as exc:
        raise VoiceUnavailable(str(exc)) from exc
    except sarvam.SarvamError as exc:
        raise VoiceUnavailable("Voice isn't working right now. Please type your question.") from exc
    if not text:
        raise AppError(
            "I couldn't hear any words. Try again a little closer to the phone.", code="no_speech"
        )
    return text, lang


CITATION = re.compile(r"\s*\[(?:S|R|P)\d+\]")


def speech_text(m: ChatMessage) -> str:
    """What to read aloud: the reply without citation labels, or the emergency steps."""
    if m.kind == MessageKind.EMERGENCY:
        e = m.meta.get("emergency") or {}
        return " ".join([e.get("title", m.content), *e.get("steps", [])])
    text = CITATION.sub("", m.content)
    text = re.sub(r"^\s*[-*]\s+", "", text, flags=re.M)
    return re.sub(r"\s+", " ", text).strip()


def _key(message_id: uuid.UUID) -> str:
    return f"speech/{message_id}.mp3"


def _exists(key: str) -> bool:
    try:
        get_storage().stat_object(get_settings().s3_bucket, key)
        return True
    except Exception:
        return False


async def speech_link(session: AsyncSession, user: User, m: ChatMessage) -> tuple[str, bool]:
    """Makes (or reuses) the reply's audio and returns a short-lived link to play it."""
    if m.role != "assistant":
        raise AppError("Only the assistant's replies can be read aloud.", code="not_a_reply")
    key = _key(m.id)
    cached = await asyncio.to_thread(_exists, key)
    if not cached:
        text = speech_text(m)
        if not text:
            raise AppError("There's nothing to read aloud.", code="empty")
        try:
            audio = await sarvam.speak(text, str(m.meta.get("language") or "en"))
        except sarvam.SarvamUnavailable as exc:
            raise VoiceUnavailable(str(exc)) from exc
        except sarvam.SarvamError as exc:
            raise VoiceUnavailable("Reading aloud isn't working right now.") from exc
        await asyncio.to_thread(
            get_storage().put_object,
            get_settings().s3_bucket,
            key,
            io.BytesIO(audio),
            len(audio),
            content_type="audio/mpeg",
        )
    token = create_link_token("speech", m.id, user.id)
    return f"/assistant/speech/{m.id}?token={token}", cached


def stream(message_id: uuid.UUID):  # type: ignore[no-untyped-def]
    response = get_storage().get_object(get_settings().s3_bucket, _key(message_id))
    try:
        yield from response.stream(64 * 1024)
    finally:
        response.close()
        response.release_conn()
