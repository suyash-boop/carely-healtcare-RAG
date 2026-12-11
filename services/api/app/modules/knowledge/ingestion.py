"""Ingestion: storage -> parse -> (redact) -> chunk -> embed -> store. Runs in the worker.

Each step is written to the job as it finishes, so the admin screen can show progress.
Re-ingesting a document replaces its chunks.
"""

import asyncio
import logging
import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.storage import get_storage
from app.modules.clinical.catalogue import LAB_TESTS
from app.modules.knowledge.chunking import chunk_sections, text_for_embedding
from app.modules.knowledge.embeddings import get_embedder
from app.modules.knowledge.models import (
    Chunk,
    DocumentStatus,
    IngestionJob,
    KnowledgeCollection,
    SourceDocument,
    Visibility,
)
from app.modules.knowledge.parsing import Section, UnsupportedDocument, parse
from app.modules.pharmacy.models import Medicine

logger = logging.getLogger(__name__)


def _now() -> datetime:
    return datetime.now(UTC)


def _read_object(key: str) -> bytes:
    response = get_storage().get_object(get_settings().s3_bucket, key)
    try:
        return response.read()
    finally:
        response.close()
        response.release_conn()


async def _allow_list(session: AsyncSession) -> list[str]:
    """Clinical words that must never be redacted as if they were names."""
    names = (await session.execute(select(Medicine.generic_name, Medicine.name))).all()
    words = {w for row in names for w in row if w}
    words |= {t.name for t in LAB_TESTS}
    words |= {"HbA1c", "TSH", "LDL", "HDL", "CRP", "ALT", "SGPT", "Haemoglobin", "Hemoglobin"}
    return sorted(words)


async def ingest(session: AsyncSession, document_id: uuid.UUID) -> None:
    doc = await session.get(SourceDocument, document_id)
    if doc is None:
        return
    collection = await session.get(KnowledgeCollection, doc.collection_id)
    assert collection is not None
    job = IngestionJob(document_id=doc.id, status="processing", started_at=_now(), steps=[])
    session.add(job)
    doc.status = DocumentStatus.PROCESSING
    doc.error = None
    await session.commit()

    async def step(name: str, detail: str) -> None:
        job.steps = [*job.steps, {"step": name, "at": _now().isoformat(), "detail": detail}]
        await session.commit()

    try:
        data = await asyncio.to_thread(_read_object, doc.object_key)
        parsed = await asyncio.to_thread(parse, data, doc.content_type)
        sections = parsed.sections
        if not sections:
            raise UnsupportedDocument("No text found in this file.")
        # A title made from the file name gives way to the document's own heading.
        from app.modules.knowledge.service import title_from

        if parsed.title and doc.title == title_from(doc.filename):
            doc.title = parsed.title[:200]
        await step("parsed", f"{len(sections)} sections")

        if collection.visibility == Visibility.PATIENT:
            from app.modules.knowledge.redaction import redact

            allow = await _allow_list(session)
            hidden = 0
            cleaned: list[Section] = []
            for s in sections:
                r = await asyncio.to_thread(redact, s.text, allow)
                hidden += r.count
                cleaned.append(Section(headings=s.headings, text=r.text, page=s.page))
            sections = cleaned
            job.redactions = hidden
            await step("redacted", f"{hidden} personal details hidden")

        settings = get_settings()
        drafts = chunk_sections(
            sections, settings.chunk_target_tokens, settings.chunk_overlap_tokens
        )
        await step("chunked", f"{len(drafts)} chunks")

        embedder = get_embedder()
        vectors = await embedder.embed(
            [text_for_embedding(doc.title, d) for d in drafts], "document"
        )
        await step("embedded", embedder.model)

        await session.execute(delete(Chunk).where(Chunk.document_id == doc.id))
        for d, v in zip(drafts, vectors, strict=True):
            session.add(
                Chunk(
                    document_id=doc.id,
                    collection_id=doc.collection_id,
                    patient_id=doc.patient_id,
                    ordinal=d.ordinal,
                    heading_path=d.heading_path,
                    page=d.page,
                    text=d.text,
                    token_count=d.token_count,
                    embedding_model=embedder.model,
                    embedding=v,
                )
            )
        doc.status = DocumentStatus.READY
        doc.chunk_count = len(drafts)
        doc.token_count = sum(d.token_count for d in drafts)
        doc.embedding_model = embedder.model
        doc.ready_at = _now()
        job.status = "done"
        job.finished_at = _now()
        await step("stored", f"{len(drafts)} chunks searchable")
    except UnsupportedDocument as exc:
        await session.rollback()
        await _fail(session, doc.id, job.id, DocumentStatus.UNSUPPORTED, str(exc))
    except Exception as exc:
        logger.exception("Ingestion failed for document %s", doc.id)
        await session.rollback()
        await _fail(session, doc.id, job.id, DocumentStatus.FAILED, f"{type(exc).__name__}: {exc}")


async def _fail(
    session: AsyncSession, document_id: uuid.UUID, job_id: uuid.UUID, status: str, message: str
) -> None:
    doc = await session.get(SourceDocument, document_id)
    job = await session.get(IngestionJob, job_id)
    if doc is not None:
        doc.status = status
        doc.error = message[:500]
    if job is not None:
        job.status = "failed"
        job.error = message[:500]
        job.finished_at = _now()
    await session.commit()
