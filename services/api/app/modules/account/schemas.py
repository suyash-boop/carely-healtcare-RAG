from pydantic import BaseModel


class Preferences(BaseModel):
    """Email choices. Patients see reminders and messages; doctors messages and alerts."""

    email_reminders: bool = True
    email_messages: bool = True
    email_alerts: bool = True


class PreferencesIn(BaseModel):
    email_reminders: bool | None = None
    email_messages: bool | None = None
    email_alerts: bool | None = None


class CloseIn(BaseModel):
    """Typed by the person, so an account isn't closed by a stray tap."""

    confirm: str
