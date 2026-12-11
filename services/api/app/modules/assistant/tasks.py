import asyncio
import uuid

from app.core import redis as redis_module
from app.core.celery_app import celery_app
from app.core.db import task_session
from app.modules.assistant import evaluation


async def _run(run_id: str) -> None:
    redis_module._client = None  # each task has its own event loop
    try:
        async with task_session() as session:
            await evaluation.run(session, uuid.UUID(run_id))
    finally:
        await redis_module.close_redis()


@celery_app.task(name="assistant.run_answer_evaluation")
def run_answer_evaluation(run_id: str) -> None:
    asyncio.run(_run(run_id))
