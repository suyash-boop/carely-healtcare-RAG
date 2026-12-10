"""Patient profile and the health details collected at onboarding (FHIR-aligned names:
Patient, Condition, AllergyIntolerance, MedicationStatement, Patient.contact, Consent)."""

import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, Timestamps, UUIDPrimaryKey


class Patient(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "patients"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    first_name: Mapped[str | None] = mapped_column(String(60))
    last_name: Mapped[str | None] = mapped_column(String(60))
    date_of_birth: Mapped[date | None] = mapped_column(Date)
    sex: Mapped[str | None] = mapped_column(String(20))
    preferred_language: Mapped[str] = mapped_column(String(10), default="en", nullable=False)

    height_cm: Mapped[float | None] = mapped_column(Float)
    weight_kg: Mapped[float | None] = mapped_column(Float)
    blood_group: Mapped[str | None] = mapped_column(String(5))

    smoking: Mapped[str | None] = mapped_column(String(20))
    alcohol: Mapped[str | None] = mapped_column(String(20))
    activity: Mapped[str | None] = mapped_column(String(20))

    no_known_allergies: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    no_current_medicines: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Onboarding steps saved or skipped so far, so people can leave and come back.
    completed_steps: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    onboarding_completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    conditions: Mapped[list["Condition"]] = relationship(
        cascade="all, delete-orphan", order_by="Condition.created_at", lazy="selectin"
    )
    allergies: Mapped[list["Allergy"]] = relationship(
        cascade="all, delete-orphan", order_by="Allergy.created_at", lazy="selectin"
    )
    medicines: Mapped[list["MedicationStatement"]] = relationship(
        cascade="all, delete-orphan", order_by="MedicationStatement.created_at", lazy="selectin"
    )
    emergency_contact: Mapped["EmergencyContact | None"] = relationship(
        cascade="all, delete-orphan", lazy="selectin", uselist=False
    )
    consents: Mapped[list["Consent"]] = relationship(cascade="all, delete-orphan", lazy="selectin")


class _PatientChild(UUIDPrimaryKey, Timestamps):
    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("patients.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )


class Condition(_PatientChild, Base):
    __tablename__ = "conditions"

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="current", nullable=False)
    kind: Mapped[str] = mapped_column(String(20), default="condition", nullable=False)


class Allergy(_PatientChild, Base):
    __tablename__ = "allergies"

    substance: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[str] = mapped_column(String(20), nullable=False)
    reaction: Mapped[str | None] = mapped_column(String(200))
    severity: Mapped[str] = mapped_column(String(20), nullable=False)


class MedicationStatement(_PatientChild, Base):
    __tablename__ = "medication_statements"

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    dose: Mapped[str | None] = mapped_column(String(60))
    frequency: Mapped[str | None] = mapped_column(String(60))
    # Set when the medicine came from a signed prescription rather than the patient's own list.
    medication_request_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("medication_requests.id", ondelete="CASCADE")
    )
    ends_on: Mapped[date | None] = mapped_column(Date)

    def active_on(self, day: date) -> bool:
        return self.ends_on is None or self.ends_on >= day


class EmergencyContact(_PatientChild, Base):
    __tablename__ = "emergency_contacts"
    __table_args__ = (UniqueConstraint("patient_id"),)

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    relationship: Mapped[str] = mapped_column(String(60), nullable=False)
    phone: Mapped[str] = mapped_column(String(25), nullable=False)


class Consent(_PatientChild, Base):
    __tablename__ = "consents"
    __table_args__ = (UniqueConstraint("patient_id", "kind"),)

    kind: Mapped[str] = mapped_column(String(30), nullable=False)
    granted: Mapped[bool] = mapped_column(Boolean, nullable=False)
    version: Mapped[str] = mapped_column(String(20), nullable=False)
    decided_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
