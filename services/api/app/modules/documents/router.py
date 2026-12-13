import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, File, Form, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.core import rls
from app.core.errors import UnauthorizedError
from app.core.security import DOCUMENT_LINK_MINUTES, check_document_token, create_document_token
from app.modules.documents import service
from app.modules.identity.deps import CurrentUser, DbSession
from app.modules.identity.models import User

router = APIRouter(prefix="/documents", tags=["documents"])


class DocumentOut(BaseModel):
    id: uuid.UUID
    kind: str
    filename: str
    content_type: str
    size_bytes: int
    created_at: datetime


@router.post(
    "",
    response_model=DocumentOut,
    status_code=status.HTTP_201_CREATED,
    name="upload_document",
    summary="Upload a PDF or photo (up to 10 MB)",
)
async def upload(
    user: CurrentUser,
    session: DbSession,
    file: Annotated[UploadFile, File()],
    kind: Annotated[str, Form()],
) -> DocumentOut:
    doc = await service.upload(session, user, file, kind)
    return DocumentOut.model_validate(doc, from_attributes=True)


@router.get("/{document_id}/content", name="get_document_content", summary="Download a document")
async def content(
    document_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> StreamingResponse:
    doc = await service.get_for(session, user, document_id)
    return StreamingResponse(
        service.stream(doc),
        media_type=doc.content_type,
        headers={"Content-Disposition": f'inline; filename="{doc.filename}"'},
    )


class DocumentLinkOut(BaseModel):
    url: str
    expires_in: int


@router.post(
    "/{document_id}/link",
    response_model=DocumentLinkOut,
    name="get_document_link",
    summary="A short-lived link for opening a document in a browser or viewer",
)
async def link(document_id: uuid.UUID, user: CurrentUser, session: DbSession) -> DocumentLinkOut:
    doc = await service.get_for(session, user, document_id)
    token = create_document_token(doc.id, user.id)
    return DocumentLinkOut(
        url=f"/documents/{doc.id}/open?token={token}", expires_in=DOCUMENT_LINK_MINUTES * 60
    )


@router.get("/{document_id}/open", name="open_document", summary="Open a document from a link")
async def open_(
    document_id: uuid.UUID, session: DbSession, token: Annotated[str, Query()]
) -> StreamingResponse:
    user_id = check_document_token(token, document_id)
    user = await session.get(User, user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("This link isn't valid.")
    # The link carries no sign-in header, so act as the user it was made for; otherwise
    # row-level security hides the document.
    await rls.act_as(session, user)
    doc = await service.get_for(session, user, document_id)
    return StreamingResponse(
        service.stream(doc),
        media_type=doc.content_type,
        headers={
            "Content-Disposition": f'inline; filename="{doc.filename}"',
            "Cache-Control": "private, no-store",
        },
    )
