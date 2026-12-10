from app.core.celery_app import celery_app
from app.modules.notifications.email import send_email


@celery_app.task(
    name="notifications.send_email",
    autoretry_for=(Exception,),
    retry_backoff=True,
    retry_kwargs={"max_retries": 5},
)
def send_email_task(to: str, subject: str, html: str, text: str) -> None:
    send_email(to, subject, html, text)
