import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Query, UploadFile
from fastapi.responses import StreamingResponse

from app.modules.identity.deps import CurrentUser, DbSession, require_role
from app.modules.identity.models import User
from app.modules.pharmacy import service
from app.modules.pharmacy.schemas import MedicineOut

router = APIRouter(tags=["pharmacy"])

AdminUser = Annotated[User, Depends(require_role("admin"))]


@router.get(
    "/pharmacy/medicines",
    response_model=list[MedicineOut],
    name="search_medicines",
    summary="Search the pharmacy catalogue by name, generic name or class",
)
async def search(
    _: CurrentUser,
    session: DbSession,
    q: Annotated[str | None, Query(max_length=80)] = None,
    form: str | None = None,
) -> list[MedicineOut]:
    return await service.search(session, q, service.valid_form(form))


@router.get(
    "/pharmacy/medicines/{medicine_id}/image",
    name="get_medicine_image",
    summary="A medicine's product photo (public: it's catalogue data, not patient data)",
)
async def image(medicine_id: uuid.UUID, session: DbSession) -> StreamingResponse:
    img = await service.first_image(session, medicine_id)
    return StreamingResponse(
        service.stream_image(img),
        media_type=img.content_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )


@router.post(
    "/admin/pharmacy/medicines/{medicine_id}/images",
    response_model=MedicineOut,
    name="upload_medicine_image",
    summary="Add a product photo to a medicine (admin)",
)
async def upload_image(
    medicine_id: uuid.UUID,
    _: AdminUser,
    session: DbSession,
    file: Annotated[UploadFile, File()],
) -> MedicineOut:
    return await service.add_image(session, medicine_id, file)
