import uuid
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import and_, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError, ConflictError, NotFoundError
from app.core.timefmt import date_label, friendly_when, hospital_tz, time_label, today, when_label
from app.modules.identity.models import User
from app.modules.notifications.service import (
    queue_appointment_booked_email,
    queue_appointment_cancelled_email,
    queue_appointment_rescheduled_email,
)
from app.modules.patients.models import Patient
from app.modules.practitioners.models import Practitioner, VerificationStatus
from app.modules.practitioners.schemas import SPECIALTIES
from app.modules.scheduling.models import Appointment, AppointmentStatus
from app.modules.scheduling.schemas import (
    AppointmentOut,
    BookIn,
    DaySlots,
    DoctorBrief,
    DoctorCard,
    Slot,
    SlotsOut,
)
from app.modules.scheduling.slots import is_bookable_time, slots_for_day

SPECIALTY_NAMES = {s["id"]: s["name"] for s in SPECIALTIES}
NEXT_AVAILABLE_DAYS = 14


def _now() -> datetime:
    return datetime.now(UTC)


def _earliest() -> datetime:
    return _now() + timedelta(minutes=get_settings().booking_min_notice_minutes)


# --- Doctors and slots ------------------------------------------------------------------


async def _approved_doctor(session: AsyncSession, doctor_id: uuid.UUID) -> Practitioner:
    doctor = await session.get(Practitioner, doctor_id)
    if doctor is None or doctor.verification_status != VerificationStatus.APPROVED:
        raise NotFoundError("Doctor not found.")
    if not doctor.weekly_hours or not doctor.slot_minutes:
        raise AppError("This doctor isn't taking bookings yet.", code="no_availability")
    return doctor


async def _busy(
    session: AsyncSession,
    doctor_id: uuid.UUID,
    start: datetime,
    end: datetime,
    *,
    ignore: uuid.UUID | None = None,
) -> list[tuple[datetime, datetime]]:
    query = select(Appointment.starts_at, Appointment.ends_at).where(
        Appointment.practitioner_id == doctor_id,
        Appointment.status == AppointmentStatus.BOOKED,
        Appointment.starts_at < end,
        Appointment.ends_at > start,
    )
    if ignore:
        query = query.where(Appointment.id != ignore)
    return [(s, e) for s, e in (await session.execute(query)).all()]


async def slots(
    session: AsyncSession,
    doctor: Practitioner,
    start: date,
    days: int,
    *,
    ignore: uuid.UUID | None = None,
) -> list[DaySlots]:
    tz = hospital_tz()
    days = max(1, min(days, 31))
    last_day = min(
        start + timedelta(days=days - 1),
        today() + timedelta(days=get_settings().booking_max_days_ahead),
    )
    window_start = datetime.combine(start, datetime.min.time(), tzinfo=tz)
    window_end = datetime.combine(last_day + timedelta(days=1), datetime.min.time(), tzinfo=tz)
    busy = await _busy(session, doctor.id, window_start, window_end, ignore=ignore)
    earliest = _earliest()

    out: list[DaySlots] = []
    day = start
    while day <= last_day:
        free = slots_for_day(
            day, doctor.weekly_hours, doctor.slot_minutes or 15, tz, earliest=earliest, busy=busy
        )
        out.append(
            DaySlots(
                date=day,
                label=date_label(day),
                weekday=f"{day:%a}",
                day=day.day,
                slots=[Slot(starts_at=s, ends_at=e, time_label=time_label(s)) for s, e in free],
            )
        )
        day += timedelta(days=1)
    return out


async def slots_out(
    session: AsyncSession, doctor_id: uuid.UUID, start: date | None, days: int
) -> SlotsOut:
    doctor = await _approved_doctor(session, doctor_id)
    first = max(start or today(), today())
    return SlotsOut(
        doctor_id=doctor.id,
        timezone=get_settings().hospital_timezone,
        days=await slots(session, doctor, first, days),
    )


async def _next_available(session: AsyncSession, doctor: Practitioner) -> datetime | None:
    if not doctor.weekly_hours or not doctor.slot_minutes:
        return None
    for day in await slots(session, doctor, today(), NEXT_AVAILABLE_DAYS):
        if day.slots:
            return day.slots[0].starts_at
    return None


def _card(doctor: Practitioner, next_available: datetime | None) -> DoctorCard:
    return DoctorCard(
        id=doctor.id,
        full_name=doctor.full_name or "Doctor",
        specialty=doctor.specialty or "",
        specialty_name=SPECIALTY_NAMES.get(doctor.specialty or "", doctor.specialty or ""),
        sub_specialty=doctor.sub_specialty,
        qualifications=doctor.qualifications,
        years_experience=doctor.years_experience,
        languages=doctor.languages,
        hospital=doctor.hospital,
        department=doctor.department,
        consultation_types=doctor.consultation_types,
        slot_minutes=doctor.slot_minutes or 15,
        next_available=next_available,
        next_available_label=when_label(next_available) if next_available else None,
    )


async def list_doctors(
    session: AsyncSession, specialty: str | None, q: str | None
) -> list[DoctorCard]:
    query = select(Practitioner).where(
        Practitioner.verification_status == VerificationStatus.APPROVED
    )
    if specialty:
        query = query.where(Practitioner.specialty == specialty)
    if q:
        like = f"%{q.strip()}%"
        query = query.where(
            or_(Practitioner.full_name.ilike(like), Practitioner.department.ilike(like))
        )
    doctors = (await session.scalars(query.order_by(Practitioner.full_name))).all()
    return [_card(d, await _next_available(session, d)) for d in doctors]


async def get_doctor(session: AsyncSession, doctor_id: uuid.UUID) -> DoctorCard:
    doctor = await _approved_doctor(session, doctor_id)
    return _card(doctor, await _next_available(session, doctor))


# --- Appointments -----------------------------------------------------------------------


async def _patient_for(session: AsyncSession, user: User) -> Patient:
    patient = await session.scalar(select(Patient).where(Patient.user_id == user.id))
    if patient is None or patient.onboarding_completed_at is None:
        raise AppError(
            "Finish setting up your profile before booking.", code="onboarding_incomplete"
        )
    return patient


def _brief(doctor: Practitioner) -> DoctorBrief:
    return DoctorBrief(
        id=doctor.id,
        full_name=doctor.full_name or "Doctor",
        specialty=doctor.specialty or "",
        specialty_name=SPECIALTY_NAMES.get(doctor.specialty or "", doctor.specialty or ""),
        department=doctor.department,
        hospital=doctor.hospital,
    )


def to_out(appt: Appointment, doctor: Practitioner) -> AppointmentOut:
    return AppointmentOut(
        id=appt.id,
        starts_at=appt.starts_at,
        ends_at=appt.ends_at,
        date_label=date_label(appt.starts_at.astimezone(hospital_tz()).date()),
        time_label=time_label(appt.starts_at),
        status=appt.status,  # type: ignore[arg-type]
        consultation_type=appt.consultation_type,  # type: ignore[arg-type]
        reason=appt.reason,
        cancel_reason=appt.cancel_reason,
        doctor=_brief(doctor),
        can_change=appt.status == AppointmentStatus.BOOKED and appt.starts_at > _now(),
    )


def _check_time(doctor: Practitioner, starts_at: datetime) -> None:
    settings = get_settings()
    if starts_at < _earliest():
        raise AppError(
            f"Choose a time at least {settings.booking_min_notice_minutes} minutes from now.",
            code="too_soon",
        )
    if starts_at.astimezone(hospital_tz()).date() > today() + timedelta(
        days=settings.booking_max_days_ahead
    ):
        raise AppError(
            f"You can book up to {settings.booking_max_days_ahead} days ahead.",
            code="too_far_ahead",
        )
    if not is_bookable_time(
        starts_at, doctor.weekly_hours, doctor.slot_minutes or 15, hospital_tz()
    ):
        raise AppError("That isn't one of the doctor's appointment times.", code="not_a_slot")


async def _flush_or_conflict(session: AsyncSession) -> None:
    try:
        await session.flush()
    except IntegrityError as exc:
        await session.rollback()
        if "no_overlap_patient" in str(exc.orig):
            raise ConflictError(
                "You already have a visit at that time.", code="patient_busy"
            ) from exc
        raise ConflictError(
            "Sorry, that time was just taken. Choose another.", code="slot_taken"
        ) from exc


async def book(session: AsyncSession, user: User, data: BookIn) -> AppointmentOut:
    patient = await _patient_for(session, user)
    doctor = await _approved_doctor(session, data.doctor_id)
    if data.consultation_type not in doctor.consultation_types:
        raise AppError("This doctor doesn't offer that kind of visit.", code="type_unavailable")
    starts_at = data.starts_at.astimezone(UTC)
    _check_time(doctor, starts_at)

    appt = Appointment(
        patient_id=patient.id,
        practitioner_id=doctor.id,
        starts_at=starts_at,
        ends_at=starts_at + timedelta(minutes=doctor.slot_minutes or 15),
        status=AppointmentStatus.BOOKED,
        consultation_type=data.consultation_type,
        reason=(data.reason or "").strip() or None,
        # Booked less than a day ahead: the confirmation is the reminder.
        reminder_sent_at=_now() if starts_at - _now() <= timedelta(hours=24) else None,
    )
    session.add(appt)
    await _flush_or_conflict(session)
    await session.commit()
    await session.refresh(appt)
    queue_appointment_booked_email(
        user.email,
        doctor.full_name or "your doctor",
        friendly_when(appt.starts_at),
        appt.consultation_type,
    )
    return to_out(appt, doctor)


async def _own(
    session: AsyncSession, user: User, appointment_id: uuid.UUID
) -> tuple[Appointment, Practitioner, Patient]:
    patient = await session.scalar(select(Patient).where(Patient.user_id == user.id))
    appt = await session.get(Appointment, appointment_id)
    if patient is None or appt is None or appt.patient_id != patient.id:
        raise NotFoundError("Appointment not found.")
    doctor = await session.get(Practitioner, appt.practitioner_id)
    assert doctor is not None
    return appt, doctor, patient


async def get(session: AsyncSession, user: User, appointment_id: uuid.UUID) -> AppointmentOut:
    appt, doctor, _ = await _own(session, user, appointment_id)
    return to_out(appt, doctor)


def _ensure_changeable(appt: Appointment) -> None:
    if appt.status != AppointmentStatus.BOOKED:
        raise ConflictError("This visit was already cancelled.", code="not_active")
    if appt.starts_at <= _now():
        raise ConflictError("This visit has already started.", code="already_started")


async def reschedule(
    session: AsyncSession, user: User, appointment_id: uuid.UUID, starts_at: datetime
) -> AppointmentOut:
    appt, doctor, _ = await _own(session, user, appointment_id)
    _ensure_changeable(appt)
    new_start = starts_at.astimezone(UTC)
    if new_start == appt.starts_at:
        return to_out(appt, doctor)
    _check_time(doctor, new_start)
    appt.starts_at = new_start
    appt.ends_at = new_start + timedelta(minutes=doctor.slot_minutes or 15)
    appt.reminder_sent_at = _now() if new_start - _now() <= timedelta(hours=24) else None
    await _flush_or_conflict(session)
    await session.commit()
    await session.refresh(appt)
    queue_appointment_rescheduled_email(
        user.email,
        doctor.full_name or "your doctor",
        friendly_when(appt.starts_at),
        appt.consultation_type,
    )
    return to_out(appt, doctor)


async def cancel(
    session: AsyncSession, user: User, appointment_id: uuid.UUID, reason: str | None
) -> AppointmentOut:
    appt, doctor, _ = await _own(session, user, appointment_id)
    _ensure_changeable(appt)
    appt.status = AppointmentStatus.CANCELLED
    appt.cancelled_at = _now()
    appt.cancel_reason = (reason or "").strip() or None
    await session.commit()
    await session.refresh(appt)
    queue_appointment_cancelled_email(
        user.email,
        doctor.full_name or "your doctor",
        friendly_when(appt.starts_at),
        appt.consultation_type,
    )
    return to_out(appt, doctor)


async def list_for_patient(session: AsyncSession, user: User, scope: str) -> list[AppointmentOut]:
    patient = await session.scalar(select(Patient).where(Patient.user_id == user.id))
    if patient is None:
        return []
    now = _now()
    query = select(Appointment, Practitioner).join(
        Practitioner, Practitioner.id == Appointment.practitioner_id
    )
    query = query.where(Appointment.patient_id == patient.id)
    if scope == "upcoming":
        query = query.where(
            Appointment.status == AppointmentStatus.BOOKED, Appointment.ends_at > now
        ).order_by(Appointment.starts_at.asc())
    else:
        query = query.where(
            or_(Appointment.status != AppointmentStatus.BOOKED, Appointment.ends_at <= now)
        ).order_by(Appointment.starts_at.desc())
    rows = (await session.execute(query.limit(50))).all()
    return [to_out(a, d) for a, d in rows]


async def next_for_patient(session: AsyncSession, patient_id: uuid.UUID) -> AppointmentOut | None:
    row = (
        await session.execute(
            select(Appointment, Practitioner)
            .join(Practitioner, Practitioner.id == Appointment.practitioner_id)
            .where(
                and_(
                    Appointment.patient_id == patient_id,
                    Appointment.status == AppointmentStatus.BOOKED,
                    Appointment.ends_at > _now(),
                )
            )
            .order_by(Appointment.starts_at.asc())
            .limit(1)
        )
    ).first()
    return to_out(row[0], row[1]) if row else None
