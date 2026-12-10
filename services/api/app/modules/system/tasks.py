import logging
import time

from celery.signals import worker_ready
from redis import Redis

from app.core.celery_app import celery_app
from app.core.config import get_settings
from app.modules.system.service import WORKER_HEARTBEAT_KEY

logger = logging.getLogger(__name__)


@celery_app.task(name="system.heartbeat")
def heartbeat() -> float:
    """Record that a worker is alive and processing jobs. The health check reads this."""
    now = time.time()
    with Redis.from_url(get_settings().redis_url) as client:
        client.set(WORKER_HEARTBEAT_KEY, now)
    return now


@celery_app.task(name="system.ping")
def ping() -> str:
    return "pong"


@worker_ready.connect
def _send_first_heartbeat(**_: object) -> None:
    logger.info("Worker ready; sending first heartbeat")
    heartbeat.delay()
