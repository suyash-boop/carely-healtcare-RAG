from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from app.modules.scheduling.slots import is_bookable_time, slots_for_day

TZ = ZoneInfo("Asia/Kolkata")
MONDAY = date(2026, 12, 14)
HOURS = [
    {"weekday": 0, "start": "09:00", "end": "10:00"},
    {"weekday": 0, "start": "14:00", "end": "15:00"},
]
LONG_AGO = datetime(2000, 1, 1, tzinfo=TZ)


def at(h: int, m: int = 0, d: date = MONDAY) -> datetime:
    return datetime(d.year, d.month, d.day, h, m, tzinfo=TZ)


def test_slots_fill_each_block() -> None:
    slots = slots_for_day(MONDAY, HOURS, 20, TZ, earliest=LONG_AGO)
    assert [s for s, _ in slots] == [at(9), at(9, 20), at(9, 40), at(14), at(14, 20), at(14, 40)]


def test_a_partial_slot_at_the_end_is_dropped() -> None:
    slots = slots_for_day(
        MONDAY, [{"weekday": 0, "start": "09:00", "end": "09:50"}], 20, TZ, earliest=LONG_AGO
    )
    assert [s for s, _ in slots] == [at(9), at(9, 20)]


def test_no_hours_means_no_slots() -> None:
    assert slots_for_day(MONDAY + timedelta(days=1), HOURS, 20, TZ, earliest=LONG_AGO) == []


def test_booked_and_too_soon_slots_are_hidden() -> None:
    slots = slots_for_day(
        MONDAY, HOURS, 20, TZ, earliest=at(9, 10), busy=[(at(14, 20), at(14, 40))]
    )
    assert [s for s, _ in slots] == [at(9, 20), at(9, 40), at(14), at(14, 40)]


def test_bookable_time_must_line_up_with_a_slot() -> None:
    assert is_bookable_time(at(9, 20), HOURS, 20, TZ)
    assert is_bookable_time(at(14, 40), HOURS, 20, TZ)
    assert not is_bookable_time(at(9, 10), HOURS, 20, TZ)
    assert not is_bookable_time(at(9, 50), HOURS, 20, TZ)  # would run past 10:00
    assert not is_bookable_time(at(12), HOURS, 20, TZ)
    assert not is_bookable_time(at(9, 20, MONDAY + timedelta(days=1)), HOURS, 20, TZ)


def test_bookable_time_accepts_other_timezones_for_the_same_instant() -> None:
    utc = at(9, 20).astimezone(ZoneInfo("UTC"))
    assert is_bookable_time(utc, HOURS, 20, TZ)
