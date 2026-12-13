import uuid
from typing import Literal

from pydantic import BaseModel, EmailStr, Field

OnboardingStatus = Literal[
    "choose_role",  # signed up, no role yet
    "patient_onboarding",
    "doctor_onboarding",
    "doctor_pending",  # submitted, waiting for an admin
    "doctor_rejected",
    "complete",
]


class UserOut(BaseModel):
    id: uuid.UUID
    email: str
    role: Literal["patient", "doctor", "admin"] | None
    status: OnboardingStatus = Field(description="Where the app should send this person next.")


class EmailStartIn(BaseModel):
    email: EmailStr


class DemoAccountOut(BaseModel):
    """An account offered for one-tap demo sign-in (temporary, for live demos)."""

    email: str
    role: str
    name: str | None


class DemoSignInIn(BaseModel):
    email: EmailStr


class EmailStartOut(BaseModel):
    resend_after_seconds: int
    expires_in_seconds: int
    dev_code: str | None = Field(
        default=None, description="Development only: the code, so you can sign in without email."
    )


class EmailVerifyIn(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")


class GoogleSignInIn(BaseModel):
    id_token: str = Field(min_length=20)


class RefreshIn(BaseModel):
    refresh_token: str = Field(min_length=20)


class SessionOut(BaseModel):
    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = Field(description="Access token lifetime in seconds.")
    user: UserOut


class ChooseRoleIn(BaseModel):
    role: Literal["patient", "doctor"]
