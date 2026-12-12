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
    # Credit for a freely licensed photo ("Photo: author, licence") and its source page.
    image_credit: str | None = None
    image_source_url: str | None = None
