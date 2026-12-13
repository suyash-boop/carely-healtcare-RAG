import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.core import rls
from app.core.errors import NotFoundError
from app.core.security import check_link_token
from app.modules.assistant import photos, service, voice
from app.modules.assistant.models import ChatAttachment
from app.modules.assistant.schemas import (
    AssistantStatus,
    AttachmentOut,
    ChatMessageOut,
    ChatSessionOut,
    FeedbackIn,
    SendIn,
    TranscriptOut,
)
from app.modules.identity.deps import DbSession, require_role
from app.modules.identity.models import User

PatientUser = Annotated[User, Depends(require_role("patient"))]

router = APIRouter(prefix="/assistant", tags=["care assistant"])


@router.get("/status", response_model=AssistantStatus, name="assistant_status")
async def get_status(user: PatientUser, session: DbSession) -> AssistantStatus:
    return await service.status(session, user)


@router.get("/sessions", response_model=list[ChatSessionOut], name="list_chats")
async def sessions(user: PatientUser, session: DbSession) -> list[ChatSessionOut]:
    return await service.list_sessions(session, user)


@router.post(
    "/sessions",
    response_model=ChatSessionOut,
    status_code=status.HTTP_201_CREATED,
    name="start_chat",
)
async def start(user: PatientUser, session: DbSession) -> ChatSessionOut:
    return await service.create_session(session, user)


@router.get(
    "/sessions/{session_id}/messages",
    response_model=list[ChatMessageOut],
    name="list_chat_messages",
)
async def history(
    session_id: uuid.UUID, user: PatientUser, session: DbSession
) -> list[ChatMessageOut]:
    return await service.messages(session, user, session_id)


@router.post(
    "/sessions/{session_id}/messages",
    name="send_chat_message",
    summary="Send a message; the reply streams back as server-sent events",
    response_description=(
        "text/event-stream. Events: user (the saved message), status (stage), sources, delta "
        "(answer text), rewrite (discard the text so far), emergency, done (the saved reply)."
    ),
)
async def send(
    session_id: uuid.UUID, body: SendIn, user: PatientUser, session: DbSession
) -> StreamingResponse:
    # Check ownership before streaming, so a wrong id is a plain 404. Then end this
    # request's read: the stream works in its own session.
    await service.messages(session, user, session_id)
    await photos.check(session, user, body.attachment_ids)
    user_id = user.id
    await session.rollback()
    return StreamingResponse(
        service.stream_turn(
            user_id, session_id, body.text, body.language, body.voice, body.attachment_ids
        ),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post(
    "/messages/{message_id}/confirm", response_model=ChatMessageOut, name="confirm_chat_booking"
)
async def confirm(
    message_id: uuid.UUID,
    user: PatientUser,
    session: DbSession,
    option: Annotated[int | None, Query(ge=0, le=9)] = None,
) -> ChatMessageOut:
    """Books the proposed time; for a message with several choices, pass which one."""
    return await service.confirm_booking(session, user, message_id, option)


@router.post(
    "/messages/{message_id}/feedback",
    status_code=status.HTTP_204_NO_CONTENT,
    name="rate_chat_answer",
)
async def rate(
    message_id: uuid.UUID, body: FeedbackIn, user: PatientUser, session: DbSession
) -> Response:
    await service.feedback(session, user, message_id, body.helpful, body.note)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/transcribe", response_model=TranscriptOut, name="transcribe_question")
async def transcribe(
    user: PatientUser,
    file: Annotated[UploadFile, File()],
    duration_ms: Annotated[int, Form(ge=0)],
    language: Annotated[str | None, Form(max_length=5)] = None,
) -> TranscriptOut:
    """A spoken question (up to 30 seconds) in any supported language, as text."""
    text, lang = await voice.transcribe(file, duration_ms, language)
    return TranscriptOut(text=text, language=lang)


class SpeechLink(BaseModel):
    url: str
    cached: bool


@router.post("/messages/{message_id}/speech", response_model=SpeechLink, name="read_reply_aloud")
async def speech(message_id: uuid.UUID, user: PatientUser, session: DbSession) -> SpeechLink:
    m = await service._own_message(session, user, message_id)
    url, cached = await voice.speech_link(session, user, m)
    return SpeechLink(url=url, cached=cached)


@router.get("/speech/{message_id}", name="play_reply_audio", include_in_schema=True)
async def play(message_id: uuid.UUID, token: Annotated[str, Query()]) -> StreamingResponse:
    check_link_token(token, "speech", message_id)
    return StreamingResponse(
        voice.stream(message_id),
        media_type="audio/mpeg",
        headers={"Cache-Control": "private, max-age=600"},
    )


@router.post("/attachments", response_model=AttachmentOut, name="attach_photo")
async def attach(
    user: PatientUser, session: DbSession, file: Annotated[UploadFile, File()]
) -> AttachmentOut:
    """Uploads a photo to send with the next message (JPEG, PNG or WebP, up to about 3.5 MB)."""
    att = await photos.upload(session, user, file)
    return AttachmentOut(id=att.id, url=photos.link(att.id, user.id), content_type=att.content_type)


@router.get("/attachments/{attachment_id}", name="view_photo")
async def view_photo(attachment_id: uuid.UUID, token: Annotated[str, Query()], session: DbSession):  # type: ignore[no-untyped-def]
    user_id = check_link_token(token, "photo", attachment_id)
    # The link carries no sign-in header, so act as the user it was made for; otherwise
    # row-level security hides the photo.
    user = await session.get(User, user_id)
    if user is None or not user.is_active:
        raise NotFoundError("Photo not found.")
    await rls.act_as(session, user)
    att = await session.get(ChatAttachment, attachment_id)
    if att is None or att.user_id != user_id:
        raise NotFoundError("Photo not found.")
    return StreamingResponse(
        photos.stream(att),
        media_type=att.content_type,
        headers={"Cache-Control": "private, max-age=600"},
    )
