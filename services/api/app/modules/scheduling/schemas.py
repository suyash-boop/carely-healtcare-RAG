import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

ConsultationType = Literal["in_person", "video"]


class DoctorCard(BaseModel):
    id: uuid.UUID
    full_name: str
    specialty: str
    specialty_name: str
    sub_specialty: str | None
    qualifications: str | None
    years_experience: int | None
    languages: list[str]
    hospital: str | None
    department: str | None
    consultation_types: list[str]
    slot_minutes: int
    next_available: datetime | None = Field(description="Earliest free slot in the next two weeks.")
    next_available_label: str | None


class Slot(BaseModel):
    starts_at: datetime
    ends_at: datetime
    time_label: str = Field(description="Hospital time, e.g. 10:30")


class DaySlots(BaseModel):
    date: date
    label: str = Field(description="e.g. Thu 12 Dec")
    weekday: str = Field(description="e.g. Thu")
    day: int
    slots: list[Slot]


class SlotsOut(BaseModel):
    doctor_id: uuid.UUID
    timezone: str
    days: list[DaySlots]


class DoctorBrief(BaseModel):
    id: uuid.UUID
    full_name: str
    specialty: str
    specialty_name: str
    department: str | None
    hospital: str | None


class AppointmentOut(BaseModel):
    id: uuid.UUID
    starts_at: datetime
    ends_at: datetime
    date_label: str
    time_label: str
    status: Literal["booked", "cancelled", "completed", "no_show"]
    consultation_type: ConsultationType
    reason: str | None
    cancel_reason: str | None
    doctor: DoctorBrief
    can_change: bool = Field(description="True while it can still be rescheduled or cancelled.")


class BookIn(BaseModel):
    doctor_id: uuid.UUID
    starts_at: datetime
    consultation_type: ConsultationType = "in_person"
    reason: str | None = Field(default=None, max_length=300)

    @field_validator("starts_at")
    @classmethod
    def aware(cls, v: datetime) -> datetime:
        if v.tzinfo is None:
            raise ValueError("include a timezone, e.g. 2026-12-12T10:30:00+05:30")
        return v


class RescheduleIn(BaseModel):
    starts_at: datetime

    @field_validator("starts_at")
    @classmethod
    def aware(cls, v: datetime) -> datetime:
        if v.tzinfo is None:
            raise ValueError("include a timezone")
        return v


class CancelIn(BaseModel):
    reason: str | None = Field(default=None, max_length=300)
