"""Dates and times as people at the hospital read them (in the hospital's timezone)."""

from datetime import date, datetime
from functools import lru_cache
from zoneinfo import ZoneInfo

from app.core.config import get_settings


@lru_cache
def hospital_tz() -> ZoneInfo:
    return ZoneInfo(get_settings().hospital_timezone)


def local(dt: datetime) -> datetime:
    return dt.astimezone(hospital_tz())


def today() -> date:
    return datetime.now(hospital_tz()).date()


def date_label(d: date) -> str:
    """Thu 12 Dec"""
    return f"{d:%a} {d.day} {d:%b}"


def time_label(dt: datetime) -> str:
    """10:30 (24-hour, hospital time)"""
    return f"{local(dt):%H:%M}"


def when_label(dt: datetime) -> str:
    """Thu 12 Dec, 10:30 (the app reformats the time for display)"""
    return f"{date_label(local(dt).date())}, {time_label(dt)}"


def friendly_when(dt: datetime) -> str:
    """Thu 12 Dec, 10:30 am (for emails, matching how the app shows times)"""
    t = local(dt)
    hour = t.hour % 12 or 12
    return f"{date_label(t.date())}, {hour}:{t.minute:02d} {'pm' if t.hour >= 12 else 'am'}"
