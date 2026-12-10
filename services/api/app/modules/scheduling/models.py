"""Appointments (FHIR Appointment). Bookable slots aren't stored: they're worked out from each
doctor's weekly hours minus their booked appointments.

Double-booking is prevented by the database itself: exclusion constraints (added in the
migration) reject two booked appointments that overlap for the same doctor or patient,
even when two people press "Confirm" at the same moment.
"""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, text
from sqlalchemy.dialects.postgresql import UUID, ExcludeConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamps, UUIDPrimaryKey


class AppointmentStatus:
    BOOKED = "booked"
    CANCELLED = "cancelled"
    COMPLETED = "completed"
    NO_SHOW = "no_show"


def _no_overlap(column: str, name: str) -> ExcludeConstraint:
    return ExcludeConstraint(
        (column, "="),
        (text("tstzrange(starts_at, ends_at, '[)')"), "&&"),
        using="gist",
        where=text("status = 'booked'"),
        name=name,
    )


class Appointment(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "appointments"
    __table_args__ = (
        _no_overlap("practitioner_id", "no_overlap_practitioner"),
        _no_overlap("patient_id", "no_overlap_patient"),
    )

    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("patients.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    practitioner_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("practitioners.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), default=AppointmentStatus.BOOKED, nullable=False
    )
    consultation_type: Mapped[str] = mapped_column(String(20), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(300))

    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancel_reason: Mapped[str | None] = mapped_column(String(300))
    reminder_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
