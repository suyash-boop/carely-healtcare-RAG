import uuid
from typing import Annotated

from fastapi import APIRouter, Depends

from app.modules.identity.deps import DbSession, require_role
from app.modules.identity.models import User
from app.modules.messaging import service
from app.modules.messaging.schemas import (
    Contact,
    MessageOut,
    SendIn,
    StartThreadIn,
    ThreadDetail,
    ThreadOut,
    UnreadCount,
)

router = APIRouter(prefix="/messages", tags=["messages"])

Member = Annotated[User, Depends(require_role("patient", "doctor"))]


@router.get("/threads", response_model=list[ThreadOut])
async def threads(user: Member, session: DbSession) -> list[ThreadOut]:
    return await service.list_threads(session, user)


@router.get("/unread", response_model=UnreadCount)
async def unread(user: Member, session: DbSession) -> UnreadCount:
    return UnreadCount(threads=await service.unread_count(session, user))


@router.get("/contacts", response_model=list[Contact])
async def contacts(user: Member, session: DbSession) -> list[Contact]:
    """Who the viewer can message: patients see their doctors, doctors their patients."""
    return await service.contacts(session, user)


@router.post("/threads", response_model=ThreadOut)
async def start(data: StartThreadIn, user: Member, session: DbSession) -> ThreadOut:
    return await service.start(session, user, data)


@router.get("/threads/{thread_id}", response_model=ThreadDetail)
async def open_thread(thread_id: uuid.UUID, user: Member, session: DbSession) -> ThreadDetail:
    return await service.open_thread(session, user, thread_id)


@router.post("/threads/{thread_id}/messages", response_model=MessageOut)
async def send(thread_id: uuid.UUID, data: SendIn, user: Member, session: DbSession) -> MessageOut:
    return await service.send(session, user, thread_id, data)
