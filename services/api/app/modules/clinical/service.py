"""Clinical records: the doctor's day, patient charts, visits, prescriptions and lab tests,
and the patient's own view of them.

Access rule: a doctor sees a patient's records only if the patient has booked a visit with
them (and the doctor is verified). Patients see only their own records.
"""

import hashlib
import json
import uuid
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, ConflictError, NotFoundError, PermissionDeniedError
from app.core.timefmt import date_label, hospital_tz, local, time_label, today, when_label
from app.modules.clinical.catalogue import LAB_TESTS, LAB_TESTS_BY_CODE, flag_for
from app.modules.clinical.models import (
    Encounter,
    EncounterStatus,
    LabOrder,
    LabOrderStatus,
    LabResult,
    MedicationRequest,
    Prescription,
    VitalSigns,
)
from app.modules.clinical.schemas import (
    AllergyBrief,
    ConditionOut,
    DoctorSchedule,
    DoctorToday,
    DocumentBrief,
    EmergencyContactOut,
    EncounterBrief,
    EncounterNotesIn,
    EncounterOut,
    HomeReading,
    LabOrderIn,
    LabOrderOut,
    LabResultIn,
    LabResultOut,
    LabTestOut,
    MedicationRequestOut,
    MedicineOnList,
    MyPatient,
    PatientBrief,
    PatientChart,
    PrescriptionIn,
    PrescriptionItemIn,
    PrescriptionOut,
    QueueResult,
    QueueVisit,
    ScheduleDay,
    VisitSummary,
    VitalsIn,
    VitalsOut,
)
from app.modules.documents.models import Document
from app.modules.identity.models import User
from app.modules.notifications.service import queue_visit_summary_email
from app.modules.patients.models import MedicationStatement, Patient
from app.modules.pharmacy.models import Medicine
from app.modules.pharmacy.service import image_path
from app.modules.practitioners.models import Practitioner, VerificationStatus
from app.modules.scheduling.models import Appointment, AppointmentStatus
from app.modules.scheduling.service import SPECIALTY_NAMES
from app.modules.tracking.models import Reading

CARE_STATUSES = (AppointmentStatus.BOOKED, AppointmentStatus.COMPLETED, AppointmentStatus.NO_SHOW)


def _now() -> datetime:
    return datetime.now(UTC)


# --- Access -----------------------------------------------------------------------------


async def doctor_for(session: AsyncSession, user: User) -> Practitioner:
    doctor = await session.scalar(select(Practitioner).where(Practitioner.user_id == user.id))
    if doctor is None or doctor.verification_status != VerificationStatus.APPROVED:
        raise PermissionDeniedError(
            "Patient records open once your account is verified.", code="not_verified"
        )
    return doctor


async def in_care(session: AsyncSession, practitioner_id: uuid.UUID, patient_id: uuid.UUID) -> bool:
    return bool(
        await session.scalar(
            select(
                exists().where(
                    Appointment.practitioner_id == practitioner_id,
                    Appointment.patient_id == patient_id,
                    Appointment.status.in_(CARE_STATUSES),
                )
            )
        )
    )


async def user_in_care_of(
    session: AsyncSession, doctor_user: User, owner_user_id: uuid.UUID
) -> bool:
    """Used by documents: may this doctor open a file the patient uploaded?"""
    doctor = await session.scalar(
        select(Practitioner).where(Practitioner.user_id == doctor_user.id)
    )
    patient = await session.scalar(select(Patient).where(Patient.user_id == owner_user_id))
    if doctor is None or patient is None:
        return False
    if doctor.verification_status != VerificationStatus.APPROVED:
        return False
    return await in_care(session, doctor.id, patient.id)


async def _patient_in_care(
    session: AsyncSession, doctor: Practitioner, patient_id: uuid.UUID
) -> Patient:
    patient = await session.get(Patient, patient_id)
    if patient is None or not await in_care(session, doctor.id, patient.id):
        raise NotFoundError("Patient not found.")
    return patient


# --- Small builders ---------------------------------------------------------------------


def age_on(dob: date | None, day: date) -> int | None:
    if dob is None:
        return None
    return day.year - dob.year - ((day.month, day.day) < (dob.month, dob.day))


def full_name(p: Patient) -> str:
    return " ".join(x for x in (p.first_name, p.last_name) if x) or "Patient"


def patient_brief(p: Patient) -> PatientBrief:
    return PatientBrief(
        id=p.id,
        full_name=full_name(p),
        age=age_on(p.date_of_birth, today()),
        sex=p.sex,
        blood_group=p.blood_group,
        allergies=[
            AllergyBrief(
                substance=a.substance, category=a.category, severity=a.severity, reaction=a.reaction
            )
            for a in p.allergies
        ],
        no_known_allergies=p.no_known_allergies,
        conditions=[c.name for c in p.conditions if c.status == "current"],
    )


def _t12(hhmm: str) -> str:
    hour, minute = (int(x) for x in hhmm.split(":"))
    suffix = "pm" if hour >= 12 else "am"
    h = hour % 12 or 12
    return f"{h}:{minute:02d} {suffix}" if minute else f"{h} {suffix}"


def hours_label(doctor: Practitioner, day: date) -> str | None:
    blocks = sorted(
        (b for b in doctor.weekly_hours if b.get("weekday") == day.weekday()),
        key=lambda b: b["start"],
    )
    if not blocks:
        return None
    return ", ".join(f"{_t12(b['start'])} to {_t12(b['end'])}" for b in blocks)


def _phase(appt: Appointment, enc: Encounter | None, now: datetime) -> str:
    if appt.status == AppointmentStatus.NO_SHOW:
        return "no_show"
    if appt.status == AppointmentStatus.COMPLETED or (
        enc is not None and enc.status == EncounterStatus.FINISHED
    ):
        return "done"
    if enc is not None:
        return "in_visit"
    if now < appt.starts_at:
        return "upcoming"
    if now < appt.ends_at:
        return "now"
    return "late"


def _queue_visit(
    appt: Appointment, patient: Patient, enc: Encounter | None, now: datetime
) -> QueueVisit:
    return QueueVisit(
        appointment_id=appt.id,
        starts_at=appt.starts_at,
        ends_at=appt.ends_at,
        date_label=date_label(local(appt.starts_at).date()),
        time_label=time_label(appt.starts_at),
        consultation_type=appt.consultation_type,  # type: ignore[arg-type]
        reason=appt.reason,
        phase=_phase(appt, enc, now),  # type: ignore[arg-type]
        encounter_id=enc.id if enc else None,
        patient=patient_brief(patient),
    )


def _vitals_out(v: VitalSigns) -> VitalsOut:
    return VitalsOut(
        id=v.id,
        recorded_at=v.recorded_at,
        when_label=when_label(v.recorded_at),
        systolic=v.systolic,
        diastolic=v.diastolic,
        heart_rate=v.heart_rate,
        temperature_c=v.temperature_c,
        spo2=v.spo2,
        respiratory_rate=v.respiratory_rate,
        weight_kg=v.weight_kg,
    )


class _Lookups:
    """Caches doctors, medicines and encounters while building one response."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.doctors: dict[uuid.UUID, Practitioner | None] = {}
        self.medicines: dict[uuid.UUID, Medicine | None] = {}
        self.encounters: dict[uuid.UUID, Encounter | None] = {}

    async def doctor(self, pid: uuid.UUID) -> Practitioner | None:
        if pid not in self.doctors:
            self.doctors[pid] = await self.session.get(Practitioner, pid)
        return self.doctors[pid]

    async def doctor_name(self, pid: uuid.UUID) -> str:
        d = await self.doctor(pid)
        return (d.full_name if d else None) or "Doctor"

    async def medicine(self, mid: uuid.UUID | None) -> Medicine | None:
        if mid is None:
            return None
        if mid not in self.medicines:
            self.medicines[mid] = await self.session.get(Medicine, mid)
        return self.medicines[mid]

    async def encounter(self, eid: uuid.UUID | None) -> Encounter | None:
        if eid is None:
            return None
        if eid not in self.encounters:
            self.encounters[eid] = await self.session.get(Encounter, eid)
        return self.encounters[eid]


async def _prescription_out(rx: Prescription, look: _Lookups) -> PrescriptionOut:
    doctor = await look.doctor(rx.practitioner_id)
    enc = await look.encounter(rx.encounter_id)
    items: list[MedicationRequestOut] = []
    for it in rx.items:
        med = await look.medicine(it.medicine_id)
        items.append(
            MedicationRequestOut(
                id=it.id,
                medicine_id=it.medicine_id,
                name=it.name,
                generic_name=it.generic_name,
                strength=it.strength,
                form=it.form,
                colour=med.colour if med else None,
                image_url=image_path(med.id) if med and med.images else None,
                prescription_only=med.prescription_only if med else True,
                dose=it.dose,
                frequency=it.frequency,
                duration_days=it.duration_days,
                instructions=it.instructions,
                starts_on=it.starts_on,
                ends_on=it.ends_on,
            )
        )
    return PrescriptionOut(
        id=rx.id,
        signed_at=rx.signed_at,
        date_label=date_label(local(rx.signed_at).date()),
        doctor_name=(doctor.full_name if doctor else None) or "Doctor",
        doctor_specialty=SPECIALTY_NAMES.get(doctor.specialty or "", None) if doctor else None,
        diagnosis=enc.diagnosis if enc else None,
        note=rx.note,
        items=items,
    )


async def _lab_out(order: LabOrder, look: _Lookups) -> LabOrderOut:
    test = LAB_TESTS_BY_CODE.get(order.test_code)
    r = order.result
    return LabOrderOut(
        id=order.id,
        test_code=order.test_code,
        test_name=order.test_name,
        group=test.group if test else None,
        priority=order.priority,  # type: ignore[arg-type]
        status=order.status,  # type: ignore[arg-type]
        note=order.note,
        ordered_at=order.ordered_at,
        ordered_label=date_label(local(order.ordered_at).date()),
        doctor_name=await look.doctor_name(order.practitioner_id),
        result=(
            LabResultOut(
                id=r.id,
                value=r.value,
                unit=r.unit,
                range_low=r.range_low,
                range_high=r.range_high,
                flag=r.flag,  # type: ignore[arg-type]
                comment=r.comment,
                resulted_at=r.resulted_at,
                resulted_label=date_label(local(r.resulted_at).date()),
                reviewed=r.reviewed_at is not None,
            )
            if r
            else None
        ),
    )


async def active_medicines(session: AsyncSession, patient: Patient) -> list[MedicineOnList]:
    look = _Lookups(session)
    day = today()
    out: list[MedicineOnList] = []
    for m in patient.medicines:
        if not m.active_on(day):
            continue
        req = (
            await session.get(MedicationRequest, m.medication_request_id)
            if m.medication_request_id
            else None
        )
        med = await look.medicine(req.medicine_id) if req else None
        prescriber = None
        if req is not None:
            rx = await session.get(Prescription, req.prescription_id)
            prescriber = await look.doctor_name(rx.practitioner_id) if rx else None
        out.append(
            MedicineOnList(
                id=m.id,
                name=m.name,
                dose=m.dose,
                frequency=m.frequency,
                source="prescribed" if req else "self",
                prescribed_by=prescriber,
                instructions=req.instructions if req else None,
                form=req.form if req else None,
                colour=med.colour if med else None,
                image_url=image_path(med.id) if med and med.images else None,
                ends_on=m.ends_on,
                ends_label=f"Until {date_label(m.ends_on)}" if m.ends_on else None,
            )
        )
    return out


async def _labs_for(session: AsyncSession, patient_id: uuid.UUID) -> list[LabOrderOut]:
    look = _Lookups(session)
    orders = (
        await session.scalars(
            select(LabOrder)
            .where(LabOrder.patient_id == patient_id, LabOrder.status != LabOrderStatus.CANCELLED)
            .order_by(LabOrder.ordered_at.desc())
            .limit(60)
        )
    ).all()
    return [await _lab_out(o, look) for o in orders]


async def _prescriptions_for(session: AsyncSession, patient_id: uuid.UUID) -> list[PrescriptionOut]:
    look = _Lookups(session)
    rows = (
        await session.scalars(
            select(Prescription)
            .where(Prescription.patient_id == patient_id)
            .order_by(Prescription.signed_at.desc())
            .limit(40)
        )
    ).all()
    return [await _prescription_out(rx, look) for rx in rows]


async def _reports_for(session: AsyncSession, patient: Patient) -> list[DocumentBrief]:
    docs = (
        await session.scalars(
            select(Document)
            .where(Document.owner_user_id == patient.user_id, Document.kind == "report")
            .order_by(Document.created_at.desc())
        )
    ).all()
    return [
        DocumentBrief(
            id=d.id,
            filename=d.filename,
            content_type=d.content_type,
            size_bytes=d.size_bytes,
            created_at=d.created_at,
            date_label=date_label(local(d.created_at).date()),
        )
        for d in docs
    ]


def lab_tests() -> list[LabTestOut]:
    return [
        LabTestOut(code=t.code, name=t.name, group=t.group, unit=t.unit, low=t.low, high=t.high)
        for t in LAB_TESTS
    ]


# --- Doctor: today and schedule ---------------------------------------------------------


def _day_bounds(day: date) -> tuple[datetime, datetime]:
    tz = hospital_tz()
    start = datetime.combine(day, datetime.min.time(), tzinfo=tz)
    return start, start + timedelta(days=1)


async def _visits_between(
    session: AsyncSession, doctor: Practitioner, start: datetime, end: datetime
) -> list[QueueVisit]:
    rows = (
        await session.execute(
            select(Appointment, Patient, Encounter)
            .join(Patient, Patient.id == Appointment.patient_id)
            .outerjoin(Encounter, Encounter.appointment_id == Appointment.id)
            .where(
                Appointment.practitioner_id == doctor.id,
                Appointment.status != AppointmentStatus.CANCELLED,
                Appointment.starts_at >= start,
                Appointment.starts_at < end,
            )
            .order_by(Appointment.starts_at)
        )
    ).all()
    now = _now()
    return [_queue_visit(a, p, e, now) for a, p, e in rows]


async def _results_to_review(session: AsyncSession, doctor: Practitioner) -> list[QueueResult]:
    rows = (
        await session.execute(
            select(LabResult, LabOrder, Patient)
            .join(LabOrder, LabOrder.id == LabResult.lab_order_id)
            .join(Patient, Patient.id == LabResult.patient_id)
            .where(LabOrder.practitioner_id == doctor.id, LabResult.reviewed_at.is_(None))
            .order_by(LabResult.resulted_at.desc())
        )
    ).all()
    return [
        QueueResult(
            result_id=r.id,
            order_id=o.id,
            test_name=o.test_name,
            value=r.value,
            unit=r.unit,
            flag=r.flag,  # type: ignore[arg-type]
            range_low=r.range_low,
            range_high=r.range_high,
            resulted_at=r.resulted_at,
            resulted_label=when_label(r.resulted_at),
            patient=patient_brief(p),
        )
        for r, o, p in rows
    ]


async def doctor_today(session: AsyncSession, user: User) -> DoctorToday:
    doctor = await doctor_for(session, user)
    day = today()
    start, end = _day_bounds(day)
    week_end = start + timedelta(days=7)
    return DoctorToday(
        doctor_name=doctor.full_name or "Doctor",
        date_label=date_label(day),
        hours_label=hours_label(doctor, day),
        visits=await _visits_between(session, doctor, start, end),
        week=await _visits_between(session, doctor, end, week_end),
        results=await _results_to_review(session, doctor),
    )


async def schedule(
    session: AsyncSession, user: User, start: date | None, days: int
) -> DoctorSchedule:
    doctor = await doctor_for(session, user)
    first = start or today()
    days = max(1, min(days, 31))
    window_start, _ = _day_bounds(first)
    window_end = window_start + timedelta(days=days)
    visits = await _visits_between(session, doctor, window_start, window_end)
    out: list[ScheduleDay] = []
    for i in range(days):
        d = first + timedelta(days=i)
        out.append(
            ScheduleDay(
                date=d,
                label=date_label(d),
                weekday=f"{d:%a}",
                day=d.day,
                hours_label=hours_label(doctor, d),
                visits=[v for v in visits if local(v.starts_at).date() == d],
            )
        )
    return DoctorSchedule(days=out)


# --- Doctor: patients and chart ---------------------------------------------------------


async def my_patients(session: AsyncSession, user: User, q: str | None) -> list[MyPatient]:
    doctor = await doctor_for(session, user)
    query = (
        select(Patient)
        .where(
            exists().where(
                Appointment.patient_id == Patient.id,
                Appointment.practitioner_id == doctor.id,
                Appointment.status.in_(CARE_STATUSES),
            )
        )
        .order_by(Patient.first_name, Patient.last_name)
    )
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.where(
            or_(
                Patient.first_name.ilike(like),
                Patient.last_name.ilike(like),
                func.concat(Patient.first_name, " ", Patient.last_name).ilike(like),
            )
        )
    patients = (await session.scalars(query.limit(100))).all()
    now = _now()
    out: list[MyPatient] = []
    for p in patients:
        appts = (
            await session.scalars(
                select(Appointment).where(
                    Appointment.patient_id == p.id,
                    Appointment.practitioner_id == doctor.id,
                    Appointment.status.in_(CARE_STATUSES),
                )
            )
        ).all()
        past = [a for a in appts if a.starts_at <= now]
        upcoming = [a for a in appts if a.starts_at > now and a.status == AppointmentStatus.BOOKED]
        last = max(past, key=lambda a: a.starts_at, default=None)
        nxt = min(upcoming, key=lambda a: a.starts_at, default=None)
        out.append(
            MyPatient(
                patient=patient_brief(p),
                last_visit_label=when_label(last.starts_at) if last else None,
                next_visit_label=when_label(nxt.starts_at) if nxt else None,
                visits=len(appts),
            )
        )
    return out


async def _home_readings(session: AsyncSession, patient_id: uuid.UUID) -> list[HomeReading]:
    out: list[HomeReading] = []
    for kind in ("blood_pressure", "heart_rate", "blood_sugar", "sleep", "weight"):
        r = await session.scalar(
            select(Reading)
            .where(Reading.patient_id == patient_id, Reading.kind == kind)
            .order_by(Reading.recorded_at.desc())
            .limit(1)
        )
        if r:
            out.append(
                HomeReading(
                    kind=r.kind,
                    value=r.value,
                    value2=r.value2,
                    context=r.context,
                    when_label=when_label(r.recorded_at),
                )
            )
    return out


async def chart(session: AsyncSession, user: User, patient_id: uuid.UUID) -> PatientChart:
    doctor = await doctor_for(session, user)
    p = await _patient_in_care(session, doctor, patient_id)
    look = _Lookups(session)

    vitals = (
        await session.scalars(
            select(VitalSigns)
            .where(VitalSigns.patient_id == p.id)
            .order_by(VitalSigns.recorded_at.desc())
            .limit(12)
        )
    ).all()
    encounters = (
        await session.scalars(
            select(Encounter)
            .where(Encounter.patient_id == p.id)
            .order_by(Encounter.started_at.desc())
            .limit(30)
        )
    ).all()

    start, end = _day_bounds(today())
    todays = [
        v
        for v in await _visits_between(session, doctor, start, end)
        if v.patient.id == p.id and v.phase not in ("done", "no_show")
    ]
    nxt = await session.scalar(
        select(Appointment)
        .where(
            Appointment.patient_id == p.id,
            Appointment.practitioner_id == doctor.id,
            Appointment.status == AppointmentStatus.BOOKED,
            Appointment.starts_at >= end,
        )
        .order_by(Appointment.starts_at)
        .limit(1)
    )

    ec = p.emergency_contact
    return PatientChart(
        patient=patient_brief(p),
        date_of_birth=p.date_of_birth,
        height_cm=p.height_cm,
        weight_kg=p.weight_kg,
        smoking=p.smoking,
        alcohol=p.alcohol,
        activity=p.activity,
        emergency_contact=(
            EmergencyContactOut(name=ec.name, relationship=ec.relationship, phone=ec.phone)
            if ec
            else None
        ),
        conditions=[ConditionOut(name=c.name, status=c.status, kind=c.kind) for c in p.conditions],
        medicines=await active_medicines(session, p),
        vitals=[_vitals_out(v) for v in vitals],
        home_readings=await _home_readings(session, p.id),
        labs=await _labs_for(session, p.id),
        prescriptions=await _prescriptions_for(session, p.id),
        encounters=[
            EncounterBrief(
                id=e.id,
                status=e.status,  # type: ignore[arg-type]
                started_at=e.started_at,
                date_label=date_label(local(e.started_at).date()),
                complaint=e.complaint,
                diagnosis=e.diagnosis,
                doctor_name=await look.doctor_name(e.practitioner_id),
            )
            for e in encounters
        ],
        reports=await _reports_for(session, p),
        today_visit=todays[0] if todays else None,
        next_visit_label=when_label(nxt.starts_at) if nxt else None,
    )


# --- Doctor: running a visit ------------------------------------------------------------


async def _encounter_out(session: AsyncSession, enc: Encounter) -> EncounterOut:
    patient = await session.get(Patient, enc.patient_id)
    assert patient is not None
    appt = await session.get(Appointment, enc.appointment_id) if enc.appointment_id else None
    look = _Lookups(session)
    look.encounters[enc.id] = enc
    vitals = (
        await session.scalars(
            select(VitalSigns)
            .where(VitalSigns.encounter_id == enc.id)
            .order_by(VitalSigns.recorded_at.desc())
        )
    ).all()
    rxs = (
        await session.scalars(
            select(Prescription)
            .where(Prescription.encounter_id == enc.id)
            .order_by(Prescription.signed_at)
        )
    ).all()
    orders = (
        await session.scalars(
            select(LabOrder).where(LabOrder.encounter_id == enc.id).order_by(LabOrder.ordered_at)
        )
    ).all()
    return EncounterOut(
        id=enc.id,
        status=enc.status,  # type: ignore[arg-type]
        started_at=enc.started_at,
        finished_at=enc.finished_at,
        complaint=enc.complaint,
        notes=enc.notes,
        diagnosis=enc.diagnosis,
        advice=enc.advice,
        appointment_id=enc.appointment_id,
        time_label=time_label(appt.starts_at) if appt else None,
        reason=appt.reason if appt else None,
        consultation_type=appt.consultation_type if appt else None,  # type: ignore[arg-type]
        patient=patient_brief(patient),
        medicines=await active_medicines(session, patient),
        vitals=[_vitals_out(v) for v in vitals],
        prescriptions=[await _prescription_out(rx, look) for rx in rxs],
        lab_orders=[await _lab_out(o, look) for o in orders],
    )


async def start_visit(session: AsyncSession, user: User, appointment_id: uuid.UUID) -> EncounterOut:
    doctor = await doctor_for(session, user)
    appt = await session.get(Appointment, appointment_id)
    if appt is None or appt.practitioner_id != doctor.id:
        raise NotFoundError("Appointment not found.")
    existing = await session.scalar(select(Encounter).where(Encounter.appointment_id == appt.id))
    if existing is not None:
        return await _encounter_out(session, existing)
    if appt.status != AppointmentStatus.BOOKED:
        raise ConflictError("This visit was cancelled.", code="not_active")
    if local(appt.starts_at).date() != today():
        raise AppError("You can start a visit on the day it's booked.", code="not_today")
    enc = Encounter(
        appointment_id=appt.id,
        patient_id=appt.patient_id,
        practitioner_id=doctor.id,
        status=EncounterStatus.IN_PROGRESS,
        started_at=_now(),
        complaint=appt.reason,
    )
    session.add(enc)
    await session.commit()
    await session.refresh(enc)
    return await _encounter_out(session, enc)


async def _own_encounter(
    session: AsyncSession, user: User, encounter_id: uuid.UUID, *, editable: bool = False
) -> tuple[Encounter, Practitioner]:
    doctor = await doctor_for(session, user)
    enc = await session.get(Encounter, encounter_id)
    if enc is None or enc.practitioner_id != doctor.id:
        raise NotFoundError("Visit not found.")
    if editable and enc.status != EncounterStatus.IN_PROGRESS:
        raise ConflictError("This visit is finished and can't be changed.", code="visit_finished")
    return enc, doctor


async def get_encounter(session: AsyncSession, user: User, encounter_id: uuid.UUID) -> EncounterOut:
    enc, _ = await _own_encounter(session, user, encounter_id)
    return await _encounter_out(session, enc)


async def update_notes(
    session: AsyncSession, user: User, encounter_id: uuid.UUID, data: EncounterNotesIn
) -> EncounterOut:
    enc, _ = await _own_encounter(session, user, encounter_id, editable=True)
    for field in data.model_fields_set:
        value = getattr(data, field)
        setattr(enc, field, (value or "").strip() or None)
    await session.commit()
    return await _encounter_out(session, enc)


async def add_vitals(
    session: AsyncSession, user: User, encounter_id: uuid.UUID, data: VitalsIn
) -> EncounterOut:
    enc, _ = await _own_encounter(session, user, encounter_id, editable=True)
    session.add(
        VitalSigns(
            patient_id=enc.patient_id,
            encounter_id=enc.id,
            recorded_by=user.id,
            recorded_at=_now(),
            **data.model_dump(),
        )
    )
    await session.commit()
    return await _encounter_out(session, enc)


def items_fingerprint(items: list[PrescriptionItemIn]) -> str:
    """Identifies a prescription's medicines, so a check can be matched to what's signed."""
    rows = [
        [
            str(i.medicine_id) if i.medicine_id else (i.name or "").strip().lower(),
            i.dose.strip().lower(),
            i.frequency,
            i.duration_days,
        ]
        for i in items
    ]
    return hashlib.sha256(json.dumps(rows).encode()).hexdigest()


async def _checked(
    session: AsyncSession, data: PrescriptionIn, doctor: Practitioner, enc: Encounter
) -> tuple[uuid.UUID | None, bool]:
    """The copilot's check for these exact items, and whether the doctor accepted its
    serious warnings. Signing past a serious warning needs an explicit go-ahead."""
    if data.check_id is None:
        return None, False
    from app.modules.copilot.models import PrescriptionCheck

    check = await session.get(PrescriptionCheck, data.check_id)
    if check is None or check.practitioner_id != doctor.id or check.patient_id != enc.patient_id:
        raise NotFoundError("Prescription check not found.")
    if check.items_hash != items_fingerprint(data.items):
        raise ConflictError(
            "The medicines changed since they were checked. Check them again.",
            code="check_outdated",
        )
    serious = any(w.get("severity") == "serious" for w in check.warnings)
    if serious and not data.acknowledged:
        raise ConflictError(
            "Review the serious warnings before signing.", code="warnings_unacknowledged"
        )
    return check.id, serious


async def prescribe(
    session: AsyncSession, user: User, encounter_id: uuid.UUID, data: PrescriptionIn
) -> EncounterOut:
    enc, doctor = await _own_encounter(session, user, encounter_id, editable=True)
    patient = await session.get(Patient, enc.patient_id)
    assert patient is not None
    check_id, overridden = await _checked(session, data, doctor, enc)
    starts = today()
    rx = Prescription(
        patient_id=enc.patient_id,
        practitioner_id=doctor.id,
        encounter_id=enc.id,
        signed_at=_now(),
        note=(data.note or "").strip() or None,
        check_id=check_id,
        warnings_acknowledged=overridden,
    )
    for i, item in enumerate(data.items):
        med = None
        if item.medicine_id is not None:
            med = await session.get(Medicine, item.medicine_id)
            if med is None or not med.active:
                raise AppError("A medicine on this prescription isn't in the catalogue.")
        name = med.name if med else (item.name or "").strip()
        ends = starts + timedelta(days=item.duration_days - 1) if item.duration_days else None
        rx.items.append(
            MedicationRequest(
                patient_id=enc.patient_id,
                medicine_id=med.id if med else None,
                position=i,
                name=name,
                generic_name=med.generic_name if med else None,
                strength=med.strength if med else None,
                form=med.form if med else None,
                dose=item.dose.strip(),
                frequency=item.frequency,
                duration_days=item.duration_days,
                instructions=(item.instructions or "").strip() or None,
                starts_on=starts,
                ends_on=ends,
            )
        )
    session.add(rx)
    await session.flush()
    # Prescribed medicines join the patient's own list, so the home dose tracker shows them.
    for req in rx.items:
        patient.medicines.append(
            MedicationStatement(
                name=req.name,
                dose=req.dose,
                frequency=req.frequency,
                medication_request_id=req.id,
                ends_on=req.ends_on,
            )
        )
    patient.no_current_medicines = False
    await session.commit()
    return await _encounter_out(session, enc)


async def order_labs(
    session: AsyncSession, user: User, encounter_id: uuid.UUID, data: LabOrderIn
) -> EncounterOut:
    enc, doctor = await _own_encounter(session, user, encounter_id, editable=True)
    now = _now()
    for code in data.tests:
        test = LAB_TESTS_BY_CODE[code]
        session.add(
            LabOrder(
                patient_id=enc.patient_id,
                practitioner_id=doctor.id,
                encounter_id=enc.id,
                test_code=test.code,
                test_name=test.name,
                priority=data.priority,
                status=LabOrderStatus.ORDERED,
                note=(data.note or "").strip() or None,
                ordered_at=now,
            )
        )
    await session.commit()
    return await _encounter_out(session, enc)


async def cancel_lab_order(
    session: AsyncSession, user: User, order_id: uuid.UUID
) -> EncounterOut | None:
    doctor = await doctor_for(session, user)
    order = await session.get(LabOrder, order_id)
    if order is None or order.practitioner_id != doctor.id:
        raise NotFoundError("Test not found.")
    if order.status != LabOrderStatus.ORDERED:
        raise ConflictError("This test already has a result.", code="already_resulted")
    order.status = LabOrderStatus.CANCELLED
    await session.commit()
    enc = await session.get(Encounter, order.encounter_id) if order.encounter_id else None
    return await _encounter_out(session, enc) if enc else None


async def finish(session: AsyncSession, user: User, encounter_id: uuid.UUID) -> EncounterOut:
    enc, doctor = await _own_encounter(session, user, encounter_id, editable=True)
    enc.status = EncounterStatus.FINISHED
    enc.finished_at = _now()
    appt = await session.get(Appointment, enc.appointment_id) if enc.appointment_id else None
    if appt is not None and appt.status == AppointmentStatus.BOOKED:
        appt.status = AppointmentStatus.COMPLETED
    await session.commit()
    out = await _encounter_out(session, enc)

    patient = await session.get(Patient, enc.patient_id)
    patient_user = await session.get(User, patient.user_id) if patient else None
    if patient_user is not None:
        queue_visit_summary_email(
            patient_user.email,
            doctor.full_name or "Your doctor",
            sum(len(rx.items) for rx in out.prescriptions),
            len(out.lab_orders),
        )
    return out


# --- Lab results ------------------------------------------------------------------------


async def _record_result(
    session: AsyncSession, order: LabOrder, data: LabResultIn, recorder: User, reviewed: bool
) -> LabOrderOut:
    if order.status == LabOrderStatus.CANCELLED:
        raise ConflictError("This test was cancelled.", code="cancelled")
    if order.result is not None:
        raise ConflictError("This test already has a result.", code="already_resulted")
    test = LAB_TESTS_BY_CODE.get(order.test_code)
    if test is None:
        raise AppError("Unknown test.", code="unknown_test")
    now = _now()
    order.result = LabResult(
        patient_id=order.patient_id,
        value=data.value,
        unit=test.unit,
        range_low=test.low,
        range_high=test.high,
        flag=flag_for(test, data.value),
        comment=(data.comment or "").strip() or None,
        resulted_at=now,
        recorded_by=recorder.id,
        reviewed_at=now if reviewed else None,
    )
    order.status = LabOrderStatus.RESULTED
    await session.commit()
    await session.refresh(order)
    return await _lab_out(order, _Lookups(session))


async def record_result(
    session: AsyncSession, user: User, order_id: uuid.UUID, data: LabResultIn
) -> LabOrderOut:
    """A doctor enters a result (from an outside lab report, say). Seen by them, so reviewed."""
    doctor = await doctor_for(session, user)
    order = await session.get(LabOrder, order_id)
    if order is None or not await in_care(session, doctor.id, order.patient_id):
        raise NotFoundError("Test not found.")
    return await _record_result(
        session, order, data, user, reviewed=order.practitioner_id == doctor.id
    )


async def lab_records_result(
    session: AsyncSession, user: User, order_id: uuid.UUID, data: LabResultIn
) -> LabOrderOut:
    """The lab (an admin account for now) enters a result: it waits in the doctor's queue."""
    order = await session.get(LabOrder, order_id)
    if order is None:
        raise NotFoundError("Test not found.")
    return await _record_result(session, order, data, user, reviewed=False)


async def review_result(session: AsyncSession, user: User, result_id: uuid.UUID) -> None:
    doctor = await doctor_for(session, user)
    result = await session.get(LabResult, result_id)
    order = await session.get(LabOrder, result.lab_order_id) if result else None
    if result is None or order is None or order.practitioner_id != doctor.id:
        raise NotFoundError("Result not found.")
    if result.reviewed_at is None:
        result.reviewed_at = _now()
        await session.commit()


async def pending_lab_orders(session: AsyncSession) -> list[LabOrderOut]:
    """For the lab: tests waiting for a result."""
    look = _Lookups(session)
    orders = (
        await session.scalars(
            select(LabOrder)
            .where(LabOrder.status == LabOrderStatus.ORDERED)
            .order_by(LabOrder.ordered_at)
        )
    ).all()
    return [await _lab_out(o, look) for o in orders]


# --- Patient side -----------------------------------------------------------------------


async def my_medicines(session: AsyncSession, patient: Patient) -> list[MedicineOnList]:
    return await active_medicines(session, patient)


async def my_prescriptions(session: AsyncSession, patient: Patient) -> list[PrescriptionOut]:
    return await _prescriptions_for(session, patient.id)


async def my_labs(session: AsyncSession, patient: Patient) -> list[LabOrderOut]:
    return await _labs_for(session, patient.id)


async def my_reports(session: AsyncSession, patient: Patient) -> list[DocumentBrief]:
    return await _reports_for(session, patient)


async def visit_summary(
    session: AsyncSession, patient: Patient, appointment_id: uuid.UUID
) -> VisitSummary:
    appt = await session.get(Appointment, appointment_id)
    if appt is None or appt.patient_id != patient.id:
        raise NotFoundError("Appointment not found.")
    enc = await session.scalar(select(Encounter).where(Encounter.appointment_id == appt.id))
    finished = enc is not None and enc.status == EncounterStatus.FINISHED
    if not finished or enc is None:
        # Nothing is shown to the patient until the doctor finishes the visit.
        return VisitSummary(
            appointment_id=appt.id,
            finished=False,
            finished_label=None,
            diagnosis=None,
            advice=None,
            vitals=None,
            prescriptions=[],
            lab_orders=[],
        )
    out = await _encounter_out(session, enc)
    return VisitSummary(
        appointment_id=appt.id,
        finished=True,
        finished_label=when_label(enc.finished_at) if enc.finished_at else None,
        diagnosis=enc.diagnosis,
        advice=enc.advice,
        vitals=out.vitals[0] if out.vitals else None,
        prescriptions=out.prescriptions,
        lab_orders=out.lab_orders,
    )
