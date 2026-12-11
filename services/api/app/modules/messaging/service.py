"""Messages between patients and doctors.

A patient can message any doctor they have booked with, and a doctor any patient in their
care (the same rule that opens a patient's records). Each pair has one thread. Reading a
thread marks it read for the reader.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError, PermissionDeniedError
from app.core.timefmt import date_label, local, time_label, today, when_label
from app.modules.audit.service import record
from app.modules.clinical.service import CARE_STATUSES, doctor_for, full_name, in_care
from app.modules.identity.models import User, wants
from app.modules.messaging.models import MessageThread, ThreadMessage
from app.modules.messaging.schemas import (
    Contact,
    MessageOut,
    SendIn,
    StartThreadIn,
    ThreadDetail,
    ThreadOut,
)
from app.modules.notifications.service import queue_new_message_email
from app.modules.patients.models import Patient
from app.modules.patients.service import get_or_create_patient
from app.modules.practitioners.models import Practitioner
from app.modules.scheduling.models import Appointment
from app.modules.scheduling.service import SPECIALTY_NAMES


def _now() -> datetime:
    return datetime.now(UTC)


@dataclass
class Viewer:
    user: User
    side: str  # patient, doctor
    patient: Patient | None = None
    doctor: Practitioner | None = None


async def viewer(session: AsyncSession, user: User) -> Viewer:
    if user.role == "doctor":
        return Viewer(user, "doctor", doctor=await doctor_for(session, user))
    if user.role == "patient":
        return Viewer(user, "patient", patient=await get_or_create_patient(session, user.id))
    raise PermissionDeniedError("Messages are between patients and their doctors.")


def short_label(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    d = local(dt).date()
    return time_label(dt) if d == today() else date_label(d)


def _unread(t: MessageThread, side: str) -> bool:
    if t.last_message_at is None or t.last_sender == side:
        return False
    seen = t.patient_read_at if side == "patient" else t.doctor_read_at
    return seen is None or seen < t.last_message_at


async def _thread_out(session: AsyncSession, t: MessageThread, v: Viewer) -> ThreadOut:
    if v.side == "patient":
        doc = await session.get(Practitioner, t.practitioner_id)
        name = (doc.full_name if doc else None) or "Your doctor"
        detail = SPECIALTY_NAMES.get(doc.specialty or "", doc.specialty) if doc else None
    else:
        p = await session.get(Patient, t.patient_id)
        name = full_name(p) if p else "Patient"
        detail = None
    return ThreadOut(
        id=t.id,
        patient_id=t.patient_id,
        practitioner_id=t.practitioner_id,
        other_name=name,
        other_detail=detail,
        last_preview=t.last_preview,
        last_sender=t.last_sender,  # type: ignore[arg-type]
        last_message_at=t.last_message_at,
        last_label=short_label(t.last_message_at),
        unread=_unread(t, v.side),
    )


def _mine(t: MessageThread, v: Viewer) -> bool:
    if v.side == "patient":
        return v.patient is not None and t.patient_id == v.patient.id
    return v.doctor is not None and t.practitioner_id == v.doctor.id


async def _own_thread(session: AsyncSession, v: Viewer, thread_id: uuid.UUID) -> MessageThread:
    t = await session.get(MessageThread, thread_id)
    if t is None or not _mine(t, v):
        raise NotFoundError("Conversation not found.")
    return t


async def list_threads(session: AsyncSession, user: User) -> list[ThreadOut]:
    v = await viewer(session, user)
    q = select(MessageThread).where(MessageThread.last_message_at.is_not(None))
    if v.side == "patient":
        assert v.patient is not None
        q = q.where(MessageThread.patient_id == v.patient.id)
    else:
        assert v.doctor is not None
        q = q.where(MessageThread.practitioner_id == v.doctor.id)
    threads = (await session.scalars(q.order_by(MessageThread.last_message_at.desc()))).all()
    return [await _thread_out(session, t, v) for t in threads]


async def unread_count(session: AsyncSession, user: User) -> int:
    return sum(1 for t in await list_threads(session, user) if t.unread)


async def contacts(session: AsyncSession, user: User) -> list[Contact]:
    """Patients: the doctors they've booked with. Doctors: the patients in their care."""
    v = await viewer(session, user)
    out: list[Contact] = []
    if v.side == "patient":
        assert v.patient is not None
        rows = (
            await session.execute(
                select(Practitioner, func.max(Appointment.starts_at))
                .join(Appointment, Appointment.practitioner_id == Practitioner.id)
                .where(
                    Appointment.patient_id == v.patient.id,
                    Appointment.status.in_(CARE_STATUSES),
                )
                .group_by(Practitioner.id)
                .order_by(func.max(Appointment.starts_at).desc())
            )
        ).all()
        for doc, _ in rows:
            tid = await session.scalar(
                select(MessageThread.id).where(
                    MessageThread.patient_id == v.patient.id,
                    MessageThread.practitioner_id == doc.id,
                )
            )
            out.append(
                Contact(
                    id=doc.id,
                    name=doc.full_name or "Doctor",
                    detail=SPECIALTY_NAMES.get(doc.specialty or "", doc.specialty),
                    thread_id=tid,
                )
            )
    else:
        assert v.doctor is not None
        rows = (
            await session.execute(
                select(Patient, func.max(Appointment.starts_at))
                .join(Appointment, Appointment.patient_id == Patient.id)
                .where(
                    Appointment.practitioner_id == v.doctor.id,
                    Appointment.status.in_(CARE_STATUSES),
                )
                .group_by(Patient.id)
                .order_by(func.max(Appointment.starts_at).desc())
            )
        ).all()
        for p, last in rows:
            tid = await session.scalar(
                select(MessageThread.id).where(
                    MessageThread.patient_id == p.id,
                    MessageThread.practitioner_id == v.doctor.id,
                )
            )
            out.append(Contact(id=p.id, name=full_name(p), detail=when_label(last), thread_id=tid))
    return out


async def thread_for(
    session: AsyncSession, patient_id: uuid.UUID, practitioner_id: uuid.UUID
) -> MessageThread:
    """The pair's thread, made if needed. Callers check the pair is in care first."""
    t = await session.scalar(
        select(MessageThread).where(
            MessageThread.patient_id == patient_id,
            MessageThread.practitioner_id == practitioner_id,
        )
    )
    if t is None:
        t = MessageThread(patient_id=patient_id, practitioner_id=practitioner_id)
        session.add(t)
        await session.flush()
    return t


async def start(session: AsyncSession, user: User, data: StartThreadIn) -> ThreadOut:
    v = await viewer(session, user)
    if v.side == "patient":
        assert v.patient is not None
        if data.practitioner_id is None:
            raise AppError("Choose a doctor to message.")
        pid, did = v.patient.id, data.practitioner_id
    else:
        assert v.doctor is not None
        if data.patient_id is None:
            raise AppError("Choose a patient to message.")
        pid, did = data.patient_id, v.doctor.id
    if not await in_care(session, did, pid):
        raise PermissionDeniedError(
            "You can message a doctor once you've booked a visit with them.", code="not_in_care"
        )
    t = await thread_for(session, pid, did)
    await session.commit()
    return await _thread_out(session, t, v)


def _message_out(m: ThreadMessage, v: Viewer) -> MessageOut:
    return MessageOut(
        id=m.id,
        sender=m.sender,  # type: ignore[arg-type]
        body=m.body,
        created_at=m.created_at,
        time_label=when_label(m.created_at),
        mine=m.sender == v.side,
    )


async def messages(
    session: AsyncSession, t: MessageThread, limit: int = 200
) -> list[ThreadMessage]:
    rows = (
        await session.scalars(
            select(ThreadMessage)
            .where(ThreadMessage.thread_id == t.id)
            .order_by(ThreadMessage.created_at.desc())
            .limit(limit)
        )
    ).all()
    return list(reversed(rows))


async def open_thread(session: AsyncSession, user: User, thread_id: uuid.UUID) -> ThreadDetail:
    v = await viewer(session, user)
    t = await _own_thread(session, v, thread_id)
    now = _now()
    if v.side == "patient":
        t.patient_read_at = now
    else:
        t.doctor_read_at = now
        record(
            session,
            "messages.read",
            actor_user_id=user.id,
            patient_id=t.patient_id,
            subject_id=t.id,
        )
    await session.commit()
    return ThreadDetail(
        thread=await _thread_out(session, t, v),
        messages=[_message_out(m, v) for m in await messages(session, t)],
    )


async def send(session: AsyncSession, user: User, thread_id: uuid.UUID, data: SendIn) -> MessageOut:
    v = await viewer(session, user)
    t = await _own_thread(session, v, thread_id)
    # Care can end (all visits cancelled); messages stop with it.
    if not await in_care(session, t.practitioner_id, t.patient_id):
        raise PermissionDeniedError("This conversation is closed.", code="not_in_care")
    body = data.body.strip()
    if not body:
        raise AppError("Write a message first.")
    now = _now()
    # Email the other person once per unread conversation, not for every message.
    other_read = t.doctor_read_at if v.side == "patient" else t.patient_read_at
    already_waiting = (
        t.last_sender == v.side
        and t.last_message_at is not None
        and (other_read is None or other_read < t.last_message_at)
    )
    if not already_waiting:
        await _email_other_side(session, t, v)
    m = ThreadMessage(
        thread_id=t.id,
        sender=v.side,
        sender_user_id=user.id,
        body=body,
        draft_id=data.draft_id if v.side == "doctor" else None,
    )
    session.add(m)
    t.last_message_at = now
    t.last_preview = body[:157] + ("…" if len(body) > 157 else "")
    t.last_sender = v.side
    if v.side == "patient":
        t.patient_read_at = now
    else:
        t.doctor_read_at = now
    record(
        session,
        "messages.send",
        actor_user_id=user.id,
        patient_id=t.patient_id,
        subject_id=t.id,
        details={"sender": v.side, "from_draft": data.draft_id is not None},
    )
    await session.commit()
    await session.refresh(m)
    return _message_out(m, v)


async def _email_other_side(session: AsyncSession, t: MessageThread, v: Viewer) -> None:
    if v.side == "patient":
        doc = await session.get(Practitioner, t.practitioner_id)
        to = await session.get(User, doc.user_id) if doc else None
        patient = v.patient
        sender = full_name(patient) if patient else "A patient"
    else:
        p = await session.get(Patient, t.patient_id)
        to = await session.get(User, p.user_id) if p else None
        sender = (v.doctor.full_name if v.doctor else None) or "Your doctor"
    if to is not None and to.is_active and wants(to, "email_messages"):
        queue_new_message_email(to.email, sender)
