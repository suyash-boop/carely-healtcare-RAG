import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.modules.clinical.catalogue import FREQUENCIES, LAB_TESTS_BY_CODE

# --- Shared pieces ----------------------------------------------------------------------


class AllergyBrief(BaseModel):
    substance: str
    category: str
    severity: str
    reaction: str | None


class PatientBrief(BaseModel):
    """Enough to tell two patients apart at a glance: name, age, sex and allergies."""

    id: uuid.UUID
    full_name: str
    age: int | None
    sex: str | None
    blood_group: str | None
    allergies: list[AllergyBrief]
    no_known_allergies: bool
    conditions: list[str]


class VitalsIn(BaseModel):
    systolic: int | None = Field(default=None, ge=60, le=260)
    diastolic: int | None = Field(default=None, ge=30, le=160)
    heart_rate: int | None = Field(default=None, ge=25, le=240)
    temperature_c: float | None = Field(default=None, ge=32, le=43)
    spo2: int | None = Field(default=None, ge=50, le=100)
    respiratory_rate: int | None = Field(default=None, ge=4, le=60)
    weight_kg: float | None = Field(default=None, ge=1, le=350)

    @model_validator(mode="after")
    def _check(self) -> "VitalsIn":
        values = self.model_dump()
        if all(v is None for v in values.values()):
            raise ValueError("Enter at least one vital sign.")
        if (self.systolic is None) != (self.diastolic is None):
            raise ValueError("Enter both numbers of the blood pressure.")
        if (
            self.systolic is not None
            and self.diastolic is not None
            and self.diastolic >= self.systolic
        ):
            raise ValueError("The lower blood pressure number must be smaller.")
        return self


class VitalsOut(VitalsIn):
    id: uuid.UUID
    recorded_at: datetime
    when_label: str

    @model_validator(mode="after")
    def _check(self) -> "VitalsOut":  # stored rows are already valid
        return self


class MedicationRequestOut(BaseModel):
    id: uuid.UUID
    medicine_id: uuid.UUID | None
    name: str
    generic_name: str | None
    strength: str | None
    form: str | None
    colour: str | None
    image_url: str | None
    prescription_only: bool
    dose: str
    frequency: str
    duration_days: int | None
    instructions: str | None
    starts_on: date
    ends_on: date | None


class PrescriptionOut(BaseModel):
    id: uuid.UUID
    signed_at: datetime
    date_label: str
    doctor_name: str
    doctor_specialty: str | None
    diagnosis: str | None
    note: str | None
    items: list[MedicationRequestOut]


class LabResultOut(BaseModel):
    id: uuid.UUID
    value: float
    unit: str
    range_low: float | None
    range_high: float | None
    flag: Literal["low", "normal", "high"]
    comment: str | None
    resulted_at: datetime
    resulted_label: str
    reviewed: bool


class LabOrderOut(BaseModel):
    id: uuid.UUID
    test_code: str
    test_name: str
    group: str | None
    priority: Literal["routine", "urgent"]
    status: Literal["ordered", "resulted", "cancelled"]
    note: str | None
    ordered_at: datetime
    ordered_label: str
    doctor_name: str
    result: LabResultOut | None


class LabTestOut(BaseModel):
    code: str
    name: str
    group: str
    unit: str
    low: float | None
    high: float | None


class MedicineOnList(BaseModel):
    """A medicine the patient takes now: their own or prescribed."""

    id: uuid.UUID
    name: str
    dose: str | None
    frequency: str | None
    source: Literal["self", "prescribed"]
    prescribed_by: str | None
    instructions: str | None
    form: str | None
    colour: str | None
    image_url: str | None
    ends_on: date | None
    ends_label: str | None


class DocumentBrief(BaseModel):
    id: uuid.UUID
    filename: str
    content_type: str
    size_bytes: int
    created_at: datetime
    date_label: str


# --- Doctor: queue and schedule -------------------------------------------------------


VisitPhase = Literal["upcoming", "now", "late", "in_visit", "done", "no_show"]


class QueueVisit(BaseModel):
    appointment_id: uuid.UUID
    starts_at: datetime
    ends_at: datetime
    date_label: str
    time_label: str
    consultation_type: Literal["in_person", "video"]
    reason: str | None
    phase: VisitPhase
    encounter_id: uuid.UUID | None
    patient: PatientBrief


class QueueResult(BaseModel):
    result_id: uuid.UUID
    order_id: uuid.UUID
    test_name: str
    value: float
    unit: str
    flag: Literal["low", "normal", "high"]
    range_low: float | None
    range_high: float | None
    resulted_at: datetime
    resulted_label: str
    patient: PatientBrief


class DoctorToday(BaseModel):
    doctor_name: str
    date_label: str
    hours_label: str | None
    visits: list[QueueVisit]
    week: list[QueueVisit]
    results: list[QueueResult]


class ScheduleDay(BaseModel):
    date: date
    label: str
    weekday: str
    day: int
    hours_label: str | None
    visits: list[QueueVisit]


class DoctorSchedule(BaseModel):
    days: list[ScheduleDay]


# --- Doctor: patients and chart ---------------------------------------------------------


class MyPatient(BaseModel):
    patient: PatientBrief
    last_visit_label: str | None
    next_visit_label: str | None
    visits: int


class EmergencyContactOut(BaseModel):
    name: str
    relationship: str
    phone: str


class ConditionOut(BaseModel):
    name: str
    status: str
    kind: str


class EncounterBrief(BaseModel):
    id: uuid.UUID
    status: Literal["in_progress", "finished"]
    started_at: datetime
    date_label: str
    complaint: str | None
    diagnosis: str | None
    doctor_name: str


class HomeReading(BaseModel):
    kind: str
    value: float
    value2: float | None
    context: str | None
    when_label: str


class PatientChart(BaseModel):
    patient: PatientBrief
    date_of_birth: date | None
    height_cm: float | None
    weight_kg: float | None
    smoking: str | None
    alcohol: str | None
    activity: str | None
    emergency_contact: EmergencyContactOut | None
    conditions: list[ConditionOut]
    medicines: list[MedicineOnList]
    vitals: list[VitalsOut]
    home_readings: list[HomeReading]
    labs: list[LabOrderOut]
    prescriptions: list[PrescriptionOut]
    encounters: list[EncounterBrief]
    reports: list[DocumentBrief]
    today_visit: QueueVisit | None
    next_visit_label: str | None


# --- Doctor: running a visit ------------------------------------------------------------


class EncounterNotesIn(BaseModel):
    complaint: str | None = Field(default=None, max_length=300)
    notes: str | None = Field(default=None, max_length=5000)
    diagnosis: str | None = Field(default=None, max_length=300)
    advice: str | None = Field(default=None, max_length=2000)


class EncounterOut(BaseModel):
    id: uuid.UUID
    status: Literal["in_progress", "finished"]
    started_at: datetime
    finished_at: datetime | None
    complaint: str | None
    notes: str | None
    diagnosis: str | None
    advice: str | None
    appointment_id: uuid.UUID | None
    time_label: str | None
    reason: str | None
    consultation_type: Literal["in_person", "video"] | None
    patient: PatientBrief
    medicines: list[MedicineOnList]
    vitals: list[VitalsOut]
    prescriptions: list[PrescriptionOut]
    lab_orders: list[LabOrderOut]


class PrescriptionItemIn(BaseModel):
    medicine_id: uuid.UUID | None = None
    name: str | None = Field(default=None, max_length=160)  # only when not in the catalogue
    dose: str = Field(min_length=1, max_length=60)
    frequency: str
    duration_days: int | None = Field(default=None, ge=1, le=365)
    instructions: str | None = Field(default=None, max_length=200)

    @field_validator("frequency")
    @classmethod
    def _frequency(cls, v: str) -> str:
        if v not in FREQUENCIES:
            raise ValueError("Choose how often from the list.")
        return v

    @model_validator(mode="after")
    def _named(self) -> "PrescriptionItemIn":
        if self.medicine_id is None and not (self.name or "").strip():
            raise ValueError("Choose a medicine.")
        return self


class PrescriptionIn(BaseModel):
    items: list[PrescriptionItemIn] = Field(min_length=1, max_length=15)
    note: str | None = Field(default=None, max_length=500)
    # The copilot's check of exactly these items, and the doctor's go-ahead past any
    # serious warnings it raised.
    check_id: uuid.UUID | None = None
    acknowledged: bool = False


class LabOrderIn(BaseModel):
    tests: list[str] = Field(min_length=1, max_length=12)
    priority: Literal["routine", "urgent"] = "routine"
    note: str | None = Field(default=None, max_length=300)

    @field_validator("tests")
    @classmethod
    def _known(cls, v: list[str]) -> list[str]:
        unknown = [t for t in v if t not in LAB_TESTS_BY_CODE]
        if unknown:
            raise ValueError(f"Unknown test: {', '.join(unknown)}")
        return list(dict.fromkeys(v))


class LabResultIn(BaseModel):
    value: float = Field(ge=0, le=100000)
    comment: str | None = Field(default=None, max_length=300)


# --- Patient side -----------------------------------------------------------------------


class VisitSummary(BaseModel):
    appointment_id: uuid.UUID
    finished: bool
    finished_label: str | None
    diagnosis: str | None
    advice: str | None
    vitals: VitalsOut | None
    prescriptions: list[PrescriptionOut]
    lab_orders: list[LabOrderOut]


class DocumentLink(BaseModel):
    url: str
    expires_in: int
