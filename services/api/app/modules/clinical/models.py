"""Clinical records written by doctors (FHIR-aligned: Encounter, Observation for vital signs,
MedicationRequest grouped into a Prescription, ServiceRequest for lab orders and Observation
for lab results).

Doctors can only read and write these for patients in their care: someone who has booked
a visit with them (see `access.py`).
"""

import uuid
from datetime import date, datetime

from sqlalchemy import Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, Timestamps, UUIDPrimaryKey


def _fk(table: str, *, nullable: bool = False, ondelete: str = "CASCADE") -> Mapped[uuid.UUID]:
    return mapped_column(
        UUID(as_uuid=True),
        ForeignKey(f"{table}.id", ondelete=ondelete),
        index=True,
        nullable=nullable,
    )


class EncounterStatus:
    IN_PROGRESS = "in_progress"
    FINISHED = "finished"


class Encounter(UUIDPrimaryKey, Timestamps, Base):
    """One visit as the doctor ran it. Started from a booked appointment."""

    __tablename__ = "encounters"

    appointment_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("appointments.id", ondelete="SET NULL"),
        unique=True,
    )
    patient_id: Mapped[uuid.UUID] = _fk("patients")
    practitioner_id: Mapped[uuid.UUID] = _fk("practitioners")
    status: Mapped[str] = mapped_column(
        String(20), default=EncounterStatus.IN_PROGRESS, nullable=False
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    # Notes. `notes` stay with the care team; `diagnosis` and `advice` are shown to the patient.
    complaint: Mapped[str | None] = mapped_column(String(300))
    notes: Mapped[str | None] = mapped_column(Text)
    diagnosis: Mapped[str | None] = mapped_column(String(300))
    advice: Mapped[str | None] = mapped_column(Text)


class VitalSigns(UUIDPrimaryKey, Timestamps, Base):
    """A set of vitals taken in clinic. Any field may be missing, but not all of them."""

    __tablename__ = "vital_signs"

    patient_id: Mapped[uuid.UUID] = _fk("patients")
    encounter_id: Mapped[uuid.UUID | None] = _fk("encounters", nullable=True)
    recorded_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    systolic: Mapped[int | None] = mapped_column(Integer)
    diastolic: Mapped[int | None] = mapped_column(Integer)
    heart_rate: Mapped[int | None] = mapped_column(Integer)
    temperature_c: Mapped[float | None] = mapped_column(Float)
    spo2: Mapped[int | None] = mapped_column(Integer)
    respiratory_rate: Mapped[int | None] = mapped_column(Integer)
    weight_kg: Mapped[float | None] = mapped_column(Float)


class Prescription(UUIDPrimaryKey, Timestamps, Base):
    """What the doctor signed in one go. Signing is the only way to create one."""

    __tablename__ = "prescriptions"

    patient_id: Mapped[uuid.UUID] = _fk("patients")
    practitioner_id: Mapped[uuid.UUID] = _fk("practitioners")
    encounter_id: Mapped[uuid.UUID | None] = _fk("encounters", nullable=True)
    signed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    note: Mapped[str | None] = mapped_column(String(500))
    # The copilot's check of this prescription, and whether the doctor signed past its
    # serious warnings.
    check_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    warnings_acknowledged: Mapped[bool] = mapped_column(
        default=False, server_default="false", nullable=False
    )

    items: Mapped[list["MedicationRequest"]] = relationship(
        cascade="all, delete-orphan", order_by="MedicationRequest.position", lazy="selectin"
    )


class MedicationRequest(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "medication_requests"

    prescription_id: Mapped[uuid.UUID] = _fk("prescriptions")
    patient_id: Mapped[uuid.UUID] = _fk("patients")
    medicine_id: Mapped[uuid.UUID | None] = _fk("medicines", nullable=True, ondelete="SET NULL")
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # Copied from the catalogue at signing, so the prescription never changes afterwards.
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    generic_name: Mapped[str | None] = mapped_column(String(160))
    strength: Mapped[str | None] = mapped_column(String(60))
    form: Mapped[str | None] = mapped_column(String(20))

    dose: Mapped[str] = mapped_column(String(60), nullable=False)
    frequency: Mapped[str] = mapped_column(String(60), nullable=False)
    duration_days: Mapped[int | None] = mapped_column(Integer)  # None: ongoing
    instructions: Mapped[str | None] = mapped_column(String(200))
    starts_on: Mapped[date] = mapped_column(Date, nullable=False)
    ends_on: Mapped[date | None] = mapped_column(Date)


class LabOrderStatus:
    ORDERED = "ordered"
    RESULTED = "resulted"
    CANCELLED = "cancelled"


class LabOrder(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "lab_orders"

    patient_id: Mapped[uuid.UUID] = _fk("patients")
    practitioner_id: Mapped[uuid.UUID] = _fk("practitioners")
    encounter_id: Mapped[uuid.UUID | None] = _fk("encounters", nullable=True)
    test_code: Mapped[str] = mapped_column(String(30), nullable=False)
    test_name: Mapped[str] = mapped_column(String(120), nullable=False)
    priority: Mapped[str] = mapped_column(String(10), default="routine", nullable=False)
    status: Mapped[str] = mapped_column(String(20), default=LabOrderStatus.ORDERED, nullable=False)
    note: Mapped[str | None] = mapped_column(String(300))
    ordered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    result: Mapped["LabResult | None"] = relationship(
        lazy="selectin", uselist=False, cascade="all, delete-orphan"
    )


class LabResult(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "lab_results"

    lab_order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("lab_orders.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    patient_id: Mapped[uuid.UUID] = _fk("patients")
    value: Mapped[float] = mapped_column(Float, nullable=False)
    unit: Mapped[str] = mapped_column(String(20), nullable=False)
    range_low: Mapped[float | None] = mapped_column(Float)
    range_high: Mapped[float | None] = mapped_column(Float)
    flag: Mapped[str] = mapped_column(String(10), nullable=False)  # low, normal, high
    comment: Mapped[str | None] = mapped_column(String(300))
    resulted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    recorded_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    # Results entered by someone other than the ordering doctor wait in their queue until seen.
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
