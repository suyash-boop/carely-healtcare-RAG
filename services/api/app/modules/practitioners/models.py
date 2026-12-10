"""Doctors (FHIR Practitioner + PractitionerRole, kept in one table for now)."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamps, UUIDPrimaryKey


class VerificationStatus:
    DRAFT = "draft"  # still filling in onboarding
    PENDING = "pending"  # submitted, waiting for an admin
    APPROVED = "approved"
    REJECTED = "rejected"


class Practitioner(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "practitioners"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    full_name: Mapped[str | None] = mapped_column(String(120))
    gender: Mapped[str | None] = mapped_column(String(20))
    languages: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)

    specialty: Mapped[str | None] = mapped_column(String(60), index=True)
    sub_specialty: Mapped[str | None] = mapped_column(String(120))
    qualifications: Mapped[str | None] = mapped_column(String(200))
    years_experience: Mapped[int | None] = mapped_column(Integer)

    registration_number: Mapped[str | None] = mapped_column(String(40))
    registration_council: Mapped[str | None] = mapped_column(String(120))
    certificate_document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="SET NULL")
    )

    hospital: Mapped[str | None] = mapped_column(String(120))
    department: Mapped[str | None] = mapped_column(String(120))
    consultation_types: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)

    # [{"weekday": 0-6 (Mon-Sun), "start": "09:00", "end": "13:00"}, ...]
    weekly_hours: Mapped[list[dict]] = mapped_column(JSONB, default=list, nullable=False)
    slot_minutes: Mapped[int | None] = mapped_column(Integer)

    completed_steps: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    verification_status: Mapped[str] = mapped_column(
        String(20), default=VerificationStatus.DRAFT, index=True, nullable=False
    )
    rejection_reason: Mapped[str | None] = mapped_column(String(500))
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    verified_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
