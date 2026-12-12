"""The scheduling agent: turns "book me a diabetes doctor on Monday morning" into one free
time it proposes. Nothing is booked until the patient confirms the card in the app.

Finding the time is plain code over the same slot logic the booking screens use, so the
assistant can only offer times a patient could have picked themselves."""

from dataclasses import dataclass
from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.timefmt import date_label, friendly_when, local, time_label, today
from app.modules.assistant.llm import BookingRequest
from app.modules.practitioners.models import Practitioner, VerificationStatus
from app.modules.scheduling.service import SPECIALTY_NAMES, slots

SEARCH_DAYS = 14


@dataclass
class Proposal:
    doctor_id: str
    doctor_name: str
    specialty_name: str
    starts_at: datetime
    consultation_type: str
    reason: str | None

    def as_meta(self) -> dict:
        when = local(self.starts_at)
        return {
            "doctor_id": self.doctor_id,
            "doctor_name": self.doctor_name,
            "specialty_name": self.specialty_name,
            "starts_at": self.starts_at.isoformat(),
            "date_label": date_label(when.date()),
            "time_label": time_label(self.starts_at),
            "consultation_type": self.consultation_type,
            "reason": self.reason,
            "status": "proposed",
        }


async def bookable_specialties(session: AsyncSession) -> list[tuple[str, str]]:
    """The specialties that have a verified doctor with hours: the only ones worth offering."""
    rows = (
        await session.scalars(
            select(Practitioner).where(
                Practitioner.verification_status == VerificationStatus.APPROVED
            )
        )
    ).all()
    ids = sorted({d.specialty for d in rows if d.specialty and d.weekly_hours and d.slot_minutes})
    return [(i, SPECIALTY_NAMES.get(i, i)) for i in ids]


def _name_matches(d: Practitioner, wanted: str) -> bool:
    def words(x: str) -> set[str]:
        return {w for w in x.lower().replace(".", " ").split() if w not in {"dr", "doctor"}}

    asked = words(wanted)
    return bool(asked) and asked <= words(d.full_name or "")


def _visit_type(d: Practitioner, wanted: str) -> str:
    if wanted != "any":
        return wanted
    return "in_person" if "in_person" in d.consultation_types else d.consultation_types[0]


def _part_ok(dt: datetime, part: str) -> bool:
    h = local(dt).hour
    return (
        part == "any"
        or (part == "morning" and h < 12)
        or (part == "afternoon" and 12 <= h < 17)
        or (part == "evening" and h >= 17)
    )


async def propose(session: AsyncSession, req: BookingRequest) -> tuple[Proposal | None, str | None]:
    """Returns the earliest matching free time, or None with the reason nothing matched."""
    query = select(Practitioner).where(
        Practitioner.verification_status == VerificationStatus.APPROVED
    )
    specialty = req.specialty if req.specialty in SPECIALTY_NAMES else None
    if specialty:
        query = query.where(Practitioner.specialty == specialty)
    doctors = [d for d in (await session.scalars(query)).all() if d.weekly_hours and d.slot_minutes]
    if req.consultation_type != "any":
        doctors = [d for d in doctors if req.consultation_type in d.consultation_types]
    if req.doctor_name:
        named = [d for d in doctors if _name_matches(d, req.doctor_name)]
        if not named:
            return None, f"I couldn't find a doctor called {req.doctor_name} taking bookings."
        doctors = named
    if not doctors:
        name = SPECIALTY_NAMES.get(specialty or "", "that kind of")
        return None, f"No {name} doctors are taking bookings right now."

    wanted: date | None = None
    if req.date:
        try:
            wanted = date.fromisoformat(req.date)
        except ValueError:
            wanted = None
    if wanted is not None and wanted < today():
        wanted = None
    start = wanted or today()
    days = 1 if wanted else SEARCH_DAYS

    best: Proposal | None = None
    for d in doctors:
        for day in await slots(session, d, start, days):
            first = next((x for x in day.slots if _part_ok(x.starts_at, req.part_of_day)), None)
            if first is None:
                continue
            if best is None or first.starts_at < best.starts_at:
                ctype = _visit_type(d, req.consultation_type)
                best = Proposal(
                    doctor_id=str(d.id),
                    doctor_name=d.full_name or "Doctor",
                    specialty_name=SPECIALTY_NAMES.get(d.specialty or "", d.specialty or ""),
                    starts_at=first.starts_at,
                    consultation_type=ctype,
                    reason=(req.reason or "").strip()[:300] or None,
                )
            break  # this doctor's earliest matching day is found
    if best is None:
        when = f"on {date_label(wanted)}" if wanted else f"in the next {SEARCH_DAYS} days"
        part = "" if req.part_of_day == "any" else f" in the {req.part_of_day}"
        return None, f"No free times{part} {when}."
    return best, None


async def proposal_text(p: Proposal, language: str = "en") -> str:
    from app.modules.assistant import language as lang_text

    kind = await lang_text.text(
        "video" if p.consultation_type == "video" else "in_person", language
    )
    return await lang_text.text(
        "booking",
        language,
        doctor=p.doctor_name,
        specialty=p.specialty_name,
        when=friendly_when(p.starts_at),
        kind=kind,
    )


MAX_OPTIONS = 5


async def options(session: AsyncSession, req: BookingRequest) -> tuple[list[Proposal], str | None]:
    """Several choices: each matching doctor's earliest free time, or, when the patient named
    a doctor, that doctor's next few free times. Same filters as propose()."""
    query = select(Practitioner).where(
        Practitioner.verification_status == VerificationStatus.APPROVED
    )
    specialty = req.specialty if req.specialty in SPECIALTY_NAMES else None
    if specialty:
        query = query.where(Practitioner.specialty == specialty)
    doctors = [d for d in (await session.scalars(query)).all() if d.weekly_hours and d.slot_minutes]
    if req.consultation_type != "any":
        doctors = [d for d in doctors if req.consultation_type in d.consultation_types]
    if req.doctor_name:
        doctors = [d for d in doctors if _name_matches(d, req.doctor_name)]
    if not doctors:
        name = SPECIALTY_NAMES.get(specialty or "", "that kind of")
        return [], f"No {name} doctors are taking bookings right now."

    wanted: date | None = None
    if req.date:
        try:
            wanted = date.fromisoformat(req.date)
        except ValueError:
            wanted = None
    if wanted is not None and wanted < today():
        wanted = None
    start = wanted or today()
    days = 1 if wanted else SEARCH_DAYS
    one_doctor = len(doctors) == 1

    found: list[Proposal] = []
    for d in doctors:
        times = []
        for day in await slots(session, d, start, days):
            times += [x.starts_at for x in day.slots if _part_ok(x.starts_at, req.part_of_day)]
            if times and not one_doctor:
                break
            if len(times) >= MAX_OPTIONS:
                break
        for t in times[: MAX_OPTIONS if one_doctor else 1]:
            found.append(
                Proposal(
                    doctor_id=str(d.id),
                    doctor_name=d.full_name or "Doctor",
                    specialty_name=SPECIALTY_NAMES.get(d.specialty or "", d.specialty or ""),
                    starts_at=t,
                    consultation_type=_visit_type(d, req.consultation_type),
                    reason=(req.reason or "").strip()[:300] or None,
                )
            )
    found.sort(key=lambda p: p.starts_at)
    if not found:
        when = f"on {date_label(wanted)}" if wanted else f"in the next {SEARCH_DAYS} days"
        part = "" if req.part_of_day == "any" else f" in the {req.part_of_day}"
        return [], f"No free times{part} {when}."
    return found[:MAX_OPTIONS], None
