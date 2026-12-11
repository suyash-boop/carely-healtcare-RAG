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
                ctype = req.consultation_type
                if ctype == "any":
                    ctype = (
                        "in_person"
                        if "in_person" in d.consultation_types
                        else d.consultation_types[0]
                    )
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
