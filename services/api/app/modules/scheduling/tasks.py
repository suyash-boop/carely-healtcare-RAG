import asyncio

from app.core.celery_app import celery_app
from app.core.db import task_session
from app.modules.scheduling.reminders import send_due_reminders


async def _run() -> int:
    async with task_session() as session:
        return await send_due_reminders(session)


@celery_app.task(name="scheduling.send_reminders")
def send_reminders() -> int:
    return asyncio.run(_run())
