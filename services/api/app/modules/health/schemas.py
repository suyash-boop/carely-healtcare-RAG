from typing import Literal

from pydantic import BaseModel, Field


class ComponentStatus(BaseModel):
    status: Literal["ok", "error"]
    latency_ms: float = Field(description="How long the check took, in milliseconds.")
    detail: str | None = Field(default=None, description="Why the check failed, if it did.")


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    version: str
    environment: str
    checks: dict[str, ComponentStatus]


class LiveResponse(BaseModel):
    status: Literal["ok"] = "ok"
