"""Bookable slots, worked out from a doctor's weekly hours. Pure functions, no database."""

from collections.abc import Iterable
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

Busy = tuple[datetime, datetime]


def _blocks_for(weekly_hours: list[dict], weekday: int) -> list[tuple[time, time]]:
    return [
        (time.fromisoformat(h["start"]), time.fromisoformat(h["end"]))
        for h in weekly_hours
        if h["weekday"] == weekday
    ]


def _overlaps(start: datetime, end: datetime, busy: Iterable[Busy]) -> bool:
    return any(start < b_end and b_start < end for b_start, b_end in busy)


def slots_for_day(
    day: date,
    weekly_hours: list[dict],
    slot_minutes: int,
    tz: ZoneInfo,
    *,
    earliest: datetime,
    busy: Iterable[Busy] = (),
) -> list[tuple[datetime, datetime]]:
    """Free slots on one day, in order. `earliest` hides slots that start too soon."""
    length = timedelta(minutes=slot_minutes)
    busy = list(busy)
    out: list[tuple[datetime, datetime]] = []
    for block_start, block_end in sorted(_blocks_for(weekly_hours, day.weekday())):
        start = datetime.combine(day, block_start, tzinfo=tz)
        block_close = datetime.combine(day, block_end, tzinfo=tz)
        while start + length <= block_close:
            end = start + length
            if start >= earliest and not _overlaps(start, end, busy):
                out.append((start, end))
            start = end
    return out


def is_bookable_time(
    starts_at: datetime, weekly_hours: list[dict], slot_minutes: int, tz: ZoneInfo
) -> bool:
    """True if starts_at is the start of one of the doctor's slots (ignoring who has booked)."""
    local = starts_at.astimezone(tz)
    if local.second or local.microsecond:
        return False
    length = timedelta(minutes=slot_minutes)
    for block_start, block_end in _blocks_for(weekly_hours, local.weekday()):
        start = datetime.combine(local.date(), block_start, tzinfo=tz)
        close = datetime.combine(local.date(), block_end, tzinfo=tz)
        if start <= local and local + length <= close and (local - start) % length == timedelta(0):
            return True
    return False
