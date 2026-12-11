import asyncio
import io
import uuid
from collections.abc import Iterator

from fastapi import UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError, NotFoundError, PermissionDeniedError
from app.core.storage import get_storage
from app.modules.documents.models import Document
from app.modules.identity.models import Role, User

ALLOWED_TYPES = {"application/pdf", "image/jpeg", "image/png", "image/heic", "image/webp"}
KINDS = {"registration_certificate", "profile_photo", "report"}


async def upload(session: AsyncSession, user: User, file: UploadFile, kind: str) -> Document:
    settings = get_settings()
    if kind not in KINDS:
        raise AppError("Unknown document type.", code="invalid_kind")
    content_type = (file.content_type or "").lower()
    if content_type not in ALLOWED_TYPES:
        raise AppError(
            "Upload a PDF or a photo (JPEG, PNG, HEIC or WebP).", code="unsupported_type"
        )

    data = await file.read(settings.max_upload_bytes + 1)
    if len(data) > settings.max_upload_bytes:
        raise AppError(
            f"Files can be up to {settings.max_upload_bytes // (1024 * 1024)} MB.",
            code="file_too_large",
        )
    if not data:
        raise AppError("The file is empty.", code="empty_file")

    key = f"users/{user.id}/{kind}/{uuid.uuid4()}"
    await asyncio.to_thread(
        get_storage().put_object,
        settings.s3_bucket,
        key,
        io.BytesIO(data),
        len(data),
        content_type=content_type,
    )
    doc = Document(
        owner_user_id=user.id,
        kind=kind,
        filename=(file.filename or "upload")[:255],
        content_type=content_type,
        size_bytes=len(data),
        object_key=key,
    )
    session.add(doc)
    await session.commit()
    await session.refresh(doc)
    if kind == "report" and user.role == Role.PATIENT:
        # Reports become searchable for the patient and their doctors.
        from app.modules.knowledge.service import add_patient_report

        await add_patient_report(session, user, doc)
    return doc


async def get_for(session: AsyncSession, user: User, document_id: uuid.UUID) -> Document:
    doc = await session.get(Document, document_id)
    if doc is None:
        raise NotFoundError("Document not found.")
    if doc.owner_user_id == user.id or user.role == Role.ADMIN:
        return doc
    if user.role == Role.DOCTOR and doc.kind == "report":
        # A patient's reports are open to doctors they've booked with.
        from app.modules.clinical.service import user_in_care_of

        if await user_in_care_of(session, user, doc.owner_user_id):
            return doc
    raise PermissionDeniedError("You can't open this document.")


def stream(doc: Document) -> Iterator[bytes]:
    response = get_storage().get_object(get_settings().s3_bucket, doc.object_key)
    try:
        yield from response.stream(64 * 1024)
    finally:
        response.close()
        response.release_conn()
