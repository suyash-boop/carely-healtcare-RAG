"""The Celery app. Tasks live in each module's tasks.py and are discovered from there.

The API enqueues tasks through this app; the worker and beat containers run it.
"""

from celery import Celery
from celery.signals import after_setup_logger, after_setup_task_logger

from app.core.config import get_settings

# Modules that own Celery tasks. Add a module here when it gets a tasks.py.
TASK_MODULES = [
    "app.modules.system",
    "app.modules.notifications",
    "app.modules.scheduling",
    "app.modules.knowledge",
    "app.modules.assistant",
]

settings = get_settings()

celery_app = Celery("hms", broker=settings.redis_url, backend=settings.redis_url)
celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    result_expires=3600,
    broker_connection_retry_on_startup=True,
)
celery_app.autodiscover_tasks(TASK_MODULES)


@after_setup_logger.connect
@after_setup_task_logger.connect
def _redact_worker_logs(**_: object) -> None:
    from app.core.logging import install_redaction

    install_redaction()


celery_app.conf.beat_schedule = {
    # Lets the health check confirm that beat and the worker are both running.
    "system-heartbeat": {
        "task": "system.heartbeat",
        "schedule": 60.0,
    },
    # Emails each booked visit's 24-hour reminder; safe to run often (it marks what it sent).
    "appointment-reminders": {
        "task": "scheduling.send_reminders",
        "schedule": 300.0,
    },
}
