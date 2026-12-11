"""Queue emails for the worker to send. Other modules call these, never the tasks directly."""

from app.modules.notifications import templates


def _enqueue(to: str, subject: str, html: str, text: str) -> None:
    from app.modules.notifications.tasks import send_email_task

    send_email_task.delay(to, subject, html, text)


def queue_login_code_email(to: str, code: str, minutes: int) -> None:
    _enqueue(to, *templates.login_code(code, minutes))


def queue_appointment_booked_email(to: str, doctor: str, when: str, visit_type: str) -> None:
    _enqueue(to, *templates.appointment_booked(doctor, when, visit_type))


def queue_appointment_rescheduled_email(to: str, doctor: str, when: str) -> None:
    _enqueue(to, *templates.appointment_rescheduled(doctor, when))


def queue_appointment_cancelled_email(to: str, doctor: str, when: str) -> None:
    _enqueue(to, *templates.appointment_cancelled(doctor, when))


def queue_appointment_reminder_email(to: str, doctor: str, when: str) -> None:
    _enqueue(to, *templates.appointment_reminder(doctor, when))


def queue_doctor_approved_email(to: str, name: str) -> None:
    _enqueue(to, *templates.doctor_approved(name))


def queue_doctor_rejected_email(to: str, name: str, reason: str) -> None:
    _enqueue(to, *templates.doctor_rejected(name, reason))


def queue_visit_summary_email(to: str, doctor: str, medicines: int, tests: int) -> None:
    _enqueue(to, *templates.visit_summary(doctor, medicines, tests))


def queue_new_message_email(to: str, sender: str) -> None:
    _enqueue(to, *templates.new_message(sender))


def queue_patient_alert_email(to: str, kind: str) -> None:
    _enqueue(to, *templates.patient_alert(kind))
