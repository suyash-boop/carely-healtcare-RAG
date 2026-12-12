import asyncio
import io
import uuid
from collections.abc import Iterator

from fastapi import UploadFile
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError, NotFoundError
from app.core.storage import get_storage
from app.modules.pharmacy.models import FORMS, Medicine, MedicineImage
from app.modules.pharmacy.schemas import MedicineOut

IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}


def image_path(medicine_id: uuid.UUID) -> str:
    return f"/pharmacy/medicines/{medicine_id}/image"


def image_url(m: Medicine) -> str | None:
    """The first photo: a Wikimedia address the app loads directly, or our own path."""
    if not m.images:
        return None
    first = m.images[0]
    return first.external_url or image_path(m.id)


def to_out(m: Medicine) -> MedicineOut:
    return MedicineOut(
        id=m.id,
        name=m.name,
        generic_name=m.generic_name,
        strength=m.strength,
        form=m.form,
        pack=m.pack,
        prescription_only=m.prescription_only,
        drug_class=m.drug_class,
        colour=m.colour,
        image_url=image_url(m),
        image_credit=m.images[0].credit_line if m.images else None,
        image_source_url=m.images[0].source_url if m.images else None,
    )


async def search(
    session: AsyncSession, q: str | None, form: str | None, limit: int = 30
) -> list[MedicineOut]:
    query = select(Medicine).where(Medicine.active.is_(True))
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.where(
            or_(
                Medicine.name.ilike(like),
                Medicine.generic_name.ilike(like),
                Medicine.drug_class.ilike(like),
            )
        )
    if form:
        query = query.where(Medicine.form == form)
    rows = (await session.scalars(query.order_by(Medicine.name).limit(limit))).all()
    return [to_out(m) for m in rows]


async def get(session: AsyncSession, medicine_id: uuid.UUID) -> Medicine:
    m = await session.get(Medicine, medicine_id)
    if m is None:
        raise NotFoundError("Medicine not found.")
    return m


async def first_image(session: AsyncSession, medicine_id: uuid.UUID) -> MedicineImage:
    image = await session.scalar(
        select(MedicineImage)
        .where(MedicineImage.medicine_id == medicine_id)
        .order_by(MedicineImage.position)
        .limit(1)
    )
    if image is None or not image.object_key:
        raise NotFoundError("This medicine has no stored photo.")
    return image


def stream_image(image: MedicineImage) -> Iterator[bytes]:
    assert image.object_key is not None
    response = get_storage().get_object(get_settings().s3_bucket, image.object_key)
    try:
        yield from response.stream(64 * 1024)
    finally:
        response.close()
        response.release_conn()


async def add_image(session: AsyncSession, medicine_id: uuid.UUID, file: UploadFile) -> MedicineOut:
    settings = get_settings()
    medicine = await get(session, medicine_id)
    content_type = (file.content_type or "").lower()
    if content_type not in IMAGE_TYPES:
        raise AppError("Upload a JPEG, PNG or WebP photo.", code="unsupported_type")
    data = await file.read(settings.max_upload_bytes + 1)
    if not data:
        raise AppError("The file is empty.", code="empty_file")
    if len(data) > settings.max_upload_bytes:
        raise AppError("Photos can be up to 10 MB.", code="file_too_large")
    key = f"pharmacy/medicines/{medicine.id}/{uuid.uuid4()}"
    await asyncio.to_thread(
        get_storage().put_object,
        settings.s3_bucket,
        key,
        io.BytesIO(data),
        len(data),
        content_type=content_type,
    )
    medicine.images.append(
        MedicineImage(object_key=key, content_type=content_type, position=len(medicine.images))
    )
    await session.commit()
    await session.refresh(medicine)
    return to_out(medicine)


def valid_form(form: str | None) -> str | None:
    if form is not None and form not in FORMS:
        raise AppError("Unknown medicine form.", code="invalid_form")
    return form
