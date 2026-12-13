import re
import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

DOCTOR_STEPS: list[str] = ["about", "specialty", "registration", "practice", "availability"]

SPECIALTIES: list[dict[str, str]] = [
    {"id": "general_medicine", "name": "General medicine"},
    {"id": "family_medicine", "name": "Family medicine"},
    {"id": "cardiology", "name": "Cardiology"},
    {"id": "endocrinology", "name": "Endocrinology"},
    {"id": "orthopaedics", "name": "Orthopaedics"},
    {"id": "paediatrics", "name": "Paediatrics"},
    {"id": "obstetrics_gynaecology", "name": "Obstetrics and gynaecology"},
    {"id": "dermatology", "name": "Dermatology"},
    {"id": "neurology", "name": "Neurology"},
    {"id": "psychiatry", "name": "Psychiatry"},
    {"id": "pulmonology", "name": "Pulmonology"},
    {"id": "gastroenterology", "name": "Gastroenterology"},
    {"id": "nephrology", "name": "Nephrology"},
    {"id": "oncology", "name": "Oncology"},
    {"id": "ent", "name": "Ear, nose and throat"},
    {"id": "ophthalmology", "name": "Ophthalmology"},
    {"id": "general_surgery", "name": "General surgery"},
    {"id": "urology", "name": "Urology"},
    {"id": "rheumatology", "name": "Rheumatology"},
    {"id": "emergency_medicine", "name": "Emergency medicine"},
    {"id": "anaesthesiology", "name": "Anaesthesiology"},
    {"id": "radiology", "name": "Radiology"},
    {"id": "dentistry", "name": "Dentistry"},
]
SPECIALTY_IDS = {s["id"] for s in SPECIALTIES}

_TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


class Specialty(BaseModel):
    id: str
    name: str


class DoctorAboutIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    gender: Literal["female", "male", "other", "undisclosed"] | None = None
    languages: list[str] = Field(min_length=1, max_length=10)


class SpecialtyIn(BaseModel):
    specialty: str
    sub_specialty: str | None = Field(default=None, max_length=120)
    qualifications: str = Field(min_length=2, max_length=200)
    years_experience: int = Field(ge=0, le=70)

    @field_validator("specialty")
    @classmethod
    def known(cls, v: str) -> str:
        if v not in SPECIALTY_IDS:
            raise ValueError("pick a specialty from the list")
        return v


class RegistrationIn(BaseModel):
    registration_number: str = Field(min_length=3, max_length=40)
    registration_council: str = Field(min_length=2, max_length=120)
    certificate_document_id: uuid.UUID


class PracticeIn(BaseModel):
    hospital: str = Field(min_length=2, max_length=120)
    department: str = Field(min_length=2, max_length=120)
    consultation_types: list[Literal["in_person", "video"]] = Field(min_length=1, max_length=2)


class WeeklyHours(BaseModel):
    weekday: int = Field(ge=0, le=6, description="0 = Monday … 6 = Sunday")
    start: str
    end: str

    @model_validator(mode="after")
    def valid_range(self) -> "WeeklyHours":
        if not (_TIME.match(self.start) and _TIME.match(self.end)):
            raise ValueError("times must look like 09:30")
        if self.start >= self.end:
            raise ValueError("start must be before end")
        return self


class AvailabilityIn(BaseModel):
    weekly_hours: list[WeeklyHours] = Field(min_length=1, max_length=21)
    slot_minutes: Literal[10, 15, 20, 30, 45, 60]


class DoctorOnboardingOut(BaseModel):
    completed_steps: list[str]
    next_step: str | None
    verification_status: Literal["draft", "pending", "approved", "rejected"]
    rejection_reason: str | None = None

    full_name: str | None = None
    gender: str | None = None
    languages: list[str] = []
    specialty: str | None = None
    sub_specialty: str | None = None
    qualifications: str | None = None
    years_experience: int | None = None
    registration_number: str | None = None
    registration_council: str | None = None
    certificate_document_id: uuid.UUID | None = None
    hospital: str | None = None
    department: str | None = None
    consultation_types: list[str] = []
    weekly_hours: list[WeeklyHours] = []
    slot_minutes: int | None = None
    submitted_at: datetime | None = None


class DoctorReviewOut(BaseModel):
    """What an admin needs to decide on a doctor's registration."""

    id: uuid.UUID
    email: str
    full_name: str | None
    gender: str | None = None
    languages: list[str] = []
    specialty: str | None
    sub_specialty: str | None = None
    qualifications: str | None = None
    years_experience: int | None = None
    registration_number: str | None
    registration_council: str | None
    certificate_document_id: uuid.UUID | None
    hospital: str | None
    department: str | None = None
    consultation_types: list[str] = []
    verification_status: str
    rejection_reason: str | None = None
    submitted_at: datetime | None
    verified_at: datetime | None = None


class RejectIn(BaseModel):
    reason: str = Field(min_length=5, max_length=500)
