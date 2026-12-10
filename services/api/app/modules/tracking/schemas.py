import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.modules.scheduling.schemas import AppointmentOut

ReadingKind = Literal["heart_rate", "blood_pressure", "blood_sugar", "sleep", "weight"]

# Plausible ranges, to catch typos (not to judge whether a value is healthy).
RANGES: dict[str, tuple[float, float]] = {
    "heart_rate": (25, 250),
    "blood_pressure": (50, 260),
    "blood_sugar": (20, 700),
    "sleep": (0, 24 * 60),
    "weight": (2, 300),
}


class ReadingIn(BaseModel):
    kind: ReadingKind
    value: float
    value2: float | None = Field(default=None, description="Diastolic, for blood pressure")
    context: Literal["fasting", "after_meal", "random"] | None = None
    recorded_at: datetime | None = None

    @model_validator(mode="after")
    def plausible(self) -> "ReadingIn":
        low, high = RANGES[self.kind]
        if not low <= self.value <= high:
            raise ValueError(f"That {self.kind.replace('_', ' ')} looks off. Check the number.")
        if self.kind == "blood_pressure" and (
            self.value2 is None or not 30 <= self.value2 <= 180 or self.value2 >= self.value
        ):
            raise ValueError("Enter blood pressure as two numbers, e.g. 120 over 80.")
        return self


class ReadingOut(BaseModel):
    id: uuid.UUID
    kind: ReadingKind
    value: float
    value2: float | None
    context: str | None
    recorded_at: datetime


class MedicineToday(BaseModel):
    id: uuid.UUID
    name: str
    dose: str | None
    frequency: str | None
    doses_per_day: int = Field(description="0 for 'when needed' medicines")
    taken_today: int


class DosesSummary(BaseModel):
    taken: int
    planned: int
    days: int = Field(description="Number of days counted (the last 7, or fewer if new)")


class HomeOut(BaseModel):
    first_name: str | None
    last_name: str | None
    next_visit: AppointmentOut | None
    doses: DosesSummary
    latest: dict[str, ReadingOut | None]
