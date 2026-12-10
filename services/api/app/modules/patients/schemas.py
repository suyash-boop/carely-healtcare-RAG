from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

PatientStep = Literal[
    "about",
    "body",
    "history",
    "allergies",
    "medicines",
    "lifestyle",
    "emergency_contact",
    "consent",
]
PATIENT_STEPS: list[str] = [
    "about",
    "body",
    "history",
    "allergies",
    "medicines",
    "lifestyle",
    "emergency_contact",
    "consent",
]
REQUIRED_STEPS = {"about", "body", "allergies", "medicines", "consent"}
SKIPPABLE_STEPS = {"history", "lifestyle", "emergency_contact"}

Sex = Literal["female", "male", "other", "undisclosed"]
BloodGroup = Literal["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]
Severity = Literal["mild", "moderate", "severe", "anaphylaxis"]

Name = Field(min_length=1, max_length=60)


class AboutIn(BaseModel):
    first_name: str = Name
    last_name: str = Name
    date_of_birth: date
    sex: Sex
    preferred_language: str = Field(default="en", min_length=2, max_length=10)

    @field_validator("first_name", "last_name")
    @classmethod
    def strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("can't be blank")
        return v

    @field_validator("date_of_birth")
    @classmethod
    def plausible(cls, v: date) -> date:
        today = date.today()
        if v > today:
            raise ValueError("can't be in the future")
        if today.year - v.year > 120:
            raise ValueError("check the year")
        return v


class BodyIn(BaseModel):
    height_cm: float = Field(ge=30, le=250)
    weight_kg: float = Field(ge=2, le=300)
    blood_group: BloodGroup | None = None


class ConditionIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    status: Literal["current", "past"] = "current"
    kind: Literal["condition", "surgery", "family"] = "condition"


class HistoryIn(BaseModel):
    conditions: list[ConditionIn] = Field(default_factory=list, max_length=50)


class AllergyIn(BaseModel):
    substance: str = Field(min_length=1, max_length=120)
    category: Literal["medicine", "food", "environment", "other"]
    reaction: str | None = Field(default=None, max_length=200)
    severity: Severity


class AllergiesIn(BaseModel):
    no_known_allergies: bool = False
    allergies: list[AllergyIn] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def decided(self) -> "AllergiesIn":
        if self.no_known_allergies and self.allergies:
            raise ValueError("Either list allergies or choose 'no known allergies', not both.")
        if not self.no_known_allergies and not self.allergies:
            raise ValueError("Add at least one allergy, or choose 'no known allergies'.")
        return self


class MedicineIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    dose: str | None = Field(default=None, max_length=60)
    frequency: str | None = Field(default=None, max_length=60)


class MedicinesIn(BaseModel):
    no_current_medicines: bool = False
    medicines: list[MedicineIn] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def decided(self) -> "MedicinesIn":
        if self.no_current_medicines and self.medicines:
            raise ValueError("Either list medicines or choose 'I don't take any', not both.")
        if not self.no_current_medicines and not self.medicines:
            raise ValueError("Add at least one medicine, or choose 'I don't take any'.")
        return self


class LifestyleIn(BaseModel):
    smoking: Literal["never", "former", "current"] | None = None
    alcohol: Literal["none", "occasional", "regular"] | None = None
    activity: Literal["low", "moderate", "high"] | None = None


class EmergencyContactIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    relationship: str = Field(min_length=1, max_length=60)
    phone: str = Field(pattern=r"^\+?[0-9 ()-]{7,20}$")


class ConsentIn(BaseModel):
    ai_records: bool = Field(
        description="Let the care assistant use my records to personalise answers."
    )
    privacy: bool = Field(description="I've read the privacy notice.")
    terms: bool = Field(description="I agree to the terms of use.")


class PatientOnboardingOut(BaseModel):
    completed_steps: list[str]
    next_step: str | None
    is_complete: bool

    first_name: str | None = None
    last_name: str | None = None
    date_of_birth: date | None = None
    sex: str | None = None
    preferred_language: str = "en"
    height_cm: float | None = None
    weight_kg: float | None = None
    blood_group: str | None = None
    conditions: list[ConditionIn] = []
    no_known_allergies: bool = False
    allergies: list[AllergyIn] = []
    no_current_medicines: bool = False
    medicines: list[MedicineIn] = []
    smoking: str | None = None
    alcohol: str | None = None
    activity: str | None = None
    emergency_contact: EmergencyContactIn | None = None
    consent: ConsentIn | None = None
