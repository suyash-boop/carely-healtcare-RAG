"""The hospital pharmacy's medicine catalogue (FHIR Medication) and product photos.

Photos live in object storage. A medicine without a photo is drawn by the app from its form
and colour, so the catalogue works before the pharmacy has photographed everything.
"""

import uuid

from sqlalchemy import Boolean, ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, Timestamps, UUIDPrimaryKey

FORMS = ("tablet", "capsule", "syrup", "inhaler", "injection", "drops", "cream", "sachet")


class Medicine(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "medicines"

    name: Mapped[str] = mapped_column(String(160), index=True, nullable=False)
    generic_name: Mapped[str] = mapped_column(String(160), index=True, nullable=False)
    strength: Mapped[str | None] = mapped_column(String(60))
    form: Mapped[str] = mapped_column(String(20), nullable=False)
    pack: Mapped[str | None] = mapped_column(String(60))  # e.g. "Strip of 10"
    prescription_only: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    drug_class: Mapped[str | None] = mapped_column(String(80))
    colour: Mapped[str | None] = mapped_column(String(7))  # hex, for the drawn fallback
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    images: Mapped[list["MedicineImage"]] = relationship(
        cascade="all, delete-orphan", order_by="MedicineImage.position", lazy="selectin"
    )


class MedicineImage(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "medicine_images"

    medicine_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("medicines.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    object_key: Mapped[str] = mapped_column(String(300), unique=True, nullable=False)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
