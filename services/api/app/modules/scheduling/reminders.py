"""24-hour appointment reminders. Run every few minutes by Celery beat (see tasks.py)."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.timefmt import friendly_when
from app.modules.identity.models import User, wants
from app.modules.notifications.service import queue_appointment_reminder_email
from app.modules.patients.models import Patient
from app.modules.practitioners.models import Practitioner
from app.modules.scheduling.models import Appointment, AppointmentStatus


async def send_due_reminders(session: AsyncSession, now: datetime | None = None) -> int:
    """Emails every booked appointment starting within 24 hours that hasn't had a reminder.
    Marking reminder_sent_at in the same transaction makes reruns safe."""
    now = now or datetime.now(UTC)
    rows = (
        await session.execute(
            select(Appointment, User, Practitioner.full_name)
            .join(Patient, Patient.id == Appointment.patient_id)
            .join(User, User.id == Patient.user_id)
            .join(Practitioner, Practitioner.id == Appointment.practitioner_id)
            .where(
                Appointment.status == AppointmentStatus.BOOKED,
                Appointment.reminder_sent_at.is_(None),
                Appointment.starts_at > now,
                Appointment.starts_at <= now + timedelta(hours=24),
            )
            .with_for_update(of=Appointment, skip_locked=True)
        )
    ).all()
    for appt, user, doctor_name in rows:
        appt.reminder_sent_at = now  # marked either way, so turning it back on doesn't flood
        if wants(user, "email_reminders"):
            queue_appointment_reminder_email(
                user.email,
                doctor_name or "your doctor",
                friendly_when(appt.starts_at),
                appt.consultation_type,
            )
    await session.commit()
    return len(rows)
