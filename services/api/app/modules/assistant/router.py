import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from fastapi.responses import StreamingResponse

from app.modules.assistant import service
from app.modules.assistant.schemas import (
    AssistantStatus,
    ChatMessageOut,
    ChatSessionOut,
    FeedbackIn,
    SendIn,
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
    user_id = user.id
    await session.rollback()
    return StreamingResponse(
        service.stream_turn(user_id, session_id, body.text),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post(
    "/messages/{message_id}/confirm", response_model=ChatMessageOut, name="confirm_chat_booking"
)
async def confirm(message_id: uuid.UUID, user: PatientUser, session: DbSession) -> ChatMessageOut:
    return await service.confirm_booking(session, user, message_id)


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
