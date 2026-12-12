"""Queue emails for the worker to send. Other modules call these, never the tasks directly."""

from app.modules.notifications import templates


def _enqueue(to: str, subject: str, html: str, text: str, kind: str = "general") -> None:
    from app.modules.notifications.tasks import send_email_task

    send_email_task.delay(to, subject, html, text, kind)


def queue_login_code_email(to: str, code: str, minutes: int) -> None:
    _enqueue(to, *templates.login_code(code, minutes), kind="login_code")


def queue_appointment_booked_email(to: str, doctor: str, when: str, visit_type: str) -> None:
    _enqueue(to, *templates.appointment_booked(doctor, when, visit_type), kind="appointment_booked")


def queue_appointment_rescheduled_email(
    to: str, doctor: str, when: str, visit_type: str | None = None
) -> None:
    _enqueue(
        to,
        *templates.appointment_rescheduled(doctor, when, visit_type),
        kind="appointment_rescheduled",
    )


def queue_appointment_cancelled_email(
    to: str, doctor: str, when: str, visit_type: str | None = None
) -> None:
    _enqueue(
        to, *templates.appointment_cancelled(doctor, when, visit_type), kind="appointment_cancelled"
    )


def queue_appointment_reminder_email(
    to: str, doctor: str, when: str, visit_type: str | None = None
) -> None:
    _enqueue(
        to, *templates.appointment_reminder(doctor, when, visit_type), kind="appointment_reminder"
    )


def queue_doctor_approved_email(to: str, name: str) -> None:
    _enqueue(to, *templates.doctor_approved(name), kind="doctor_approved")


def queue_doctor_rejected_email(to: str, name: str, reason: str) -> None:
    _enqueue(to, *templates.doctor_rejected(name, reason), kind="doctor_rejected")


def queue_visit_summary_email(to: str, doctor: str, medicines: int, tests: int) -> None:
    _enqueue(to, *templates.visit_summary(doctor, medicines, tests), kind="visit_summary")


def queue_new_message_email(to: str, sender: str) -> None:
    _enqueue(to, *templates.new_message(sender), kind="new_message")


def queue_patient_alert_email(to: str, kind: str) -> None:
    _enqueue(to, *templates.patient_alert(kind), kind="patient_alert")
