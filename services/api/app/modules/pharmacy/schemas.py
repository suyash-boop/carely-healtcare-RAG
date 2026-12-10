import uuid

from pydantic import BaseModel


class MedicineOut(BaseModel):
    id: uuid.UUID
    name: str
    generic_name: str
    strength: str | None
    form: str
    pack: str | None
    prescription_only: bool
    drug_class: str | None
    colour: str | None
    # Path on this API (no sign-in needed); null until the pharmacy uploads a photo.
    image_url: str | None
