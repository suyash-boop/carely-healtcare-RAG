import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, File, Form, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.modules.documents import service
from app.modules.identity.deps import CurrentUser, DbSession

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
