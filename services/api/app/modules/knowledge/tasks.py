import asyncio
import uuid

from app.core.celery_app import celery_app
from app.core.db import task_session
from app.modules.knowledge import evaluation, ingestion


async def _ingest(document_id: str) -> None:
    async with task_session() as session:
        await ingestion.ingest(session, uuid.UUID(document_id))


async def _evaluate(run_id: str) -> None:
    async with task_session() as session:
        await evaluation.run(session, uuid.UUID(run_id))


@celery_app.task(name="knowledge.ingest_document")
def ingest_document(document_id: str) -> None:
    asyncio.run(_ingest(document_id))


@celery_app.task(name="knowledge.run_evaluation")
def run_evaluation(run_id: str) -> None:
    asyncio.run(_evaluate(run_id))
