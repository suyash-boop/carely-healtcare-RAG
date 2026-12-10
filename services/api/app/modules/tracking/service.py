import uuid
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError
from app.core.timefmt import local, today
from app.modules.patients.models import MedicationStatement, Patient
from app.modules.scheduling.service import next_for_patient
from app.modules.tracking.models import DoseLog, Reading
from app.modules.tracking.schemas import DosesSummary, HomeOut, MedicineToday, ReadingIn, ReadingOut

HOME_KINDS = ("heart_rate", "sleep", "blood_sugar", "blood_pressure")
WINDOW_DAYS = 7


def doses_per_day(frequency: str | None) -> int:
    """How many doses a day the frequency chosen at onboarding means. 'When needed' counts 0."""
    f = (frequency or "").strip().lower()
    if "when" in f or "needed" in f:
        return 0
    if "three" in f or "3" in f:
        return 3
    if "twice" in f or "two" in f or "2" in f:
        return 2
    return 1


def _reading_out(r: Reading) -> ReadingOut:
    return ReadingOut(
        id=r.id,
        kind=r.kind,
        value=r.value,
        value2=r.value2,
        context=r.context,
        recorded_at=r.recorded_at,  # type: ignore[arg-type]
    )


async def add_reading(session: AsyncSession, patient: Patient, data: ReadingIn) -> ReadingOut:
    recorded_at = data.recorded_at or datetime.now(UTC)
    if recorded_at > datetime.now(UTC) + timedelta(minutes=5):
        raise AppError("A reading can't be in the future.", code="future_reading")
    reading = Reading(
        patient_id=patient.id,
        kind=data.kind,
        value=data.value,
        value2=data.value2,
        context=data.context,
        recorded_at=recorded_at,
    )
    session.add(reading)
    await session.commit()
    await session.refresh(reading)
    return _reading_out(reading)


async def latest_readings(
    session: AsyncSession, patient_id: uuid.UUID
) -> dict[str, ReadingOut | None]:
    out: dict[str, ReadingOut | None] = {}
    for kind in HOME_KINDS:
        r = await session.scalar(
            select(Reading)
            .where(Reading.patient_id == patient_id, Reading.kind == kind)
            .order_by(Reading.recorded_at.desc())
            .limit(1)
        )
        out[kind] = _reading_out(r) if r else None
    return out


async def medicines_today(session: AsyncSession, patient: Patient) -> list[MedicineToday]:
    day = today()
    counts = dict(
        (
            await session.execute(
                select(DoseLog.medication_id, func.count())
                .where(DoseLog.patient_id == patient.id, DoseLog.for_date == day)
                .group_by(DoseLog.medication_id)
            )
        ).all()
    )
    return [
        MedicineToday(
            id=m.id,
            name=m.name,
            dose=m.dose,
            frequency=m.frequency,
            doses_per_day=doses_per_day(m.frequency),
            taken_today=counts.get(m.id, 0),
        )
        for m in patient.medicines
        if m.active_on(day)
    ]


async def _medicine(patient: Patient, medication_id: uuid.UUID) -> MedicationStatement:
    med = next(
        (m for m in patient.medicines if m.id == medication_id and m.active_on(today())), None
    )
    if med is None:
        raise NotFoundError("Medicine not found.")
    return med


async def take_dose(
    session: AsyncSession, patient: Patient, medication_id: uuid.UUID
) -> list[MedicineToday]:
    med = await _medicine(patient, medication_id)
    day = today()
    taken = (
        await session.scalar(
            select(func.count()).where(DoseLog.medication_id == med.id, DoseLog.for_date == day)
        )
        or 0
    )
    planned = doses_per_day(med.frequency)
    if planned and taken >= planned:
        raise AppError("You've already logged all of today's doses.", code="all_doses_taken")
    session.add(
        DoseLog(
            patient_id=patient.id,
            medication_id=med.id,
            for_date=day,
            dose_number=taken + 1,
            taken_at=datetime.now(UTC),
        )
    )
    await session.commit()
    return await medicines_today(session, patient)


async def undo_dose(
    session: AsyncSession, patient: Patient, medication_id: uuid.UUID
) -> list[MedicineToday]:
    med = await _medicine(patient, medication_id)
    day = today()
    last = await session.scalar(
        select(func.max(DoseLog.dose_number)).where(
            DoseLog.medication_id == med.id, DoseLog.for_date == day
        )
    )
    if last:
        await session.execute(
            delete(DoseLog).where(
                DoseLog.medication_id == med.id,
                DoseLog.for_date == day,
                DoseLog.dose_number == last,
            )
        )
        await session.commit()
    return await medicines_today(session, patient)


async def doses_summary(
    session: AsyncSession, patient: Patient, *, end: date | None = None
) -> DosesSummary:
    """Doses logged vs planned over the last 7 days (counting each medicine from the day it
    was added, so a new patient isn't shown as having missed a week)."""
    end = end or today()
    window_start = end - timedelta(days=WINDOW_DAYS - 1)
    planned = 0
    days_counted = 0
    for med in patient.medicines:
        per_day = doses_per_day(med.frequency)
        if not per_day:
            continue
        first = max(window_start, local(med.created_at).date())
        last = min(end, med.ends_on) if med.ends_on else end
        days = (last - first).days + 1
        if days > 0:
            planned += per_day * days
            days_counted = max(days_counted, days)
    taken = (
        await session.scalar(
            select(func.count()).where(
                DoseLog.patient_id == patient.id,
                DoseLog.for_date >= window_start,
                DoseLog.for_date <= end,
            )
        )
        or 0
    )
    return DosesSummary(
        taken=min(taken, planned) if planned else taken, planned=planned, days=days_counted
    )


async def home(session: AsyncSession, patient: Patient) -> HomeOut:
    return HomeOut(
        first_name=patient.first_name,
        last_name=patient.last_name,
        next_visit=await next_for_patient(session, patient.id),
        doses=await doses_summary(session, patient),
        latest=await latest_readings(session, patient.id),
    )
