import httpx

from app.core.celery_app import celery_app
from app.modules.notifications.email import EmailTemporaryError, send_email


def idempotency_key(kind: str, task_id: str | None) -> str | None:
    """The same for every retry of one task (Celery keeps the task id), so Resend sends
    the email at most once even if a retry follows a send whose reply was lost."""
    return f"{kind}/{task_id}" if task_id else None


@celery_app.task(
    bind=True,
    name="notifications.send_email",
    # Only network trouble, 429 and 5xx. A rejected email (4xx) fails once and is logged.
    autoretry_for=(httpx.TransportError, EmailTemporaryError),
    retry_backoff=True,
    retry_backoff_max=600,
    retry_kwargs={"max_retries": 5},
)
def send_email_task(
    self, to: str, subject: str, html: str, text: str, kind: str = "general"
) -> str | None:
    return send_email(
        to,
        subject,
        html,
        text,
        kind=kind,
        idempotency_key=idempotency_key(kind, self.request.id),
    )
