"""What patients log at home: readings (FHIR Observation) and medicine doses taken
(FHIR MedicationAdministration, self-reported)."""

import uuid
from datetime import date, datetime

from sqlalchemy import Date, DateTime, Float, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamps, UUIDPrimaryKey


class Reading(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "readings"

    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("patients.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    # heart_rate (bpm), blood_pressure (value=systolic, value2=diastolic, mmHg),
    # blood_sugar (mg/dL), sleep (minutes), weight (kg)
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    value: Mapped[float] = mapped_column(Float, nullable=False)
    value2: Mapped[float | None] = mapped_column(Float)
    context: Mapped[str | None] = mapped_column(String(20))  # e.g. fasting, after_meal
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )


class DoseLog(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "dose_logs"
    __table_args__ = (UniqueConstraint("medication_id", "for_date", "dose_number"),)

    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("patients.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    medication_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("medication_statements.id", ondelete="CASCADE"),
        nullable=False,
    )
    for_date: Mapped[date] = mapped_column(Date, nullable=False)
    dose_number: Mapped[int] = mapped_column(Integer, nullable=False)
    taken_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
