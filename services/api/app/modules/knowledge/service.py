"""Knowledge base operations: collections, uploads, patient reports, search with access
rules, and evaluation runs. Ingestion and evaluation themselves run in the worker."""

import asyncio
import contextlib
import hashlib
import io
import uuid

from fastapi import UploadFile
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError, ConflictError, NotFoundError, PermissionDeniedError
from app.core.storage import get_storage
from app.modules.documents.models import Document
from app.modules.identity.models import Role, User
from app.modules.knowledge.embeddings import get_embedder
from app.modules.knowledge.models import (
    DocumentStatus,
    EvalRun,
    EvalSet,
    IngestionJob,
    KnowledgeCollection,
    SourceDocument,
    Visibility,
)
from app.modules.knowledge.parsing import PDF_TYPE, TEXT_TYPES, content_type_for
from app.modules.knowledge.retrieval import Scope, public_collections, retrieve
from app.modules.knowledge.schemas import (
    CollectionOut,
    EvalRunOut,
    EvalSetOut,
    JobOut,
    JobStep,
    KnowledgeDocumentOut,
    KnowledgeOverview,
    SearchHit,
    SearchIn,
    SearchOut,
)
from app.modules.patients.models import Patient

COLLECTIONS = [
    (
        "guidelines",
        "Clinical guidelines",
        "Care pathways and protocols the hospital follows.",
        Visibility.EVERYONE,
    ),
    (
        "drugs",
        "Medicine information",
        "Leaflets for the medicines in the pharmacy catalogue.",
        Visibility.EVERYONE,
    ),
    (
        "hospital",
        "Hospital information",
        "Visiting hours, departments, test preparation, billing.",
        Visibility.EVERYONE,
    ),
    (
        "patient_docs",
        "Patient documents",
        "Reports patients upload. Private to them and their doctors.",
        Visibility.PATIENT,
    ),
]
PATIENT_DOCS = "patient_docs"


def enqueue_ingest(document_id: uuid.UUID) -> None:
    from app.modules.knowledge.tasks import ingest_document

    ingest_document.delay(str(document_id))


def enqueue_eval(run_id: uuid.UUID) -> None:
    from app.modules.knowledge.tasks import run_evaluation

    run_evaluation.delay(str(run_id))


async def ensure_collections(session: AsyncSession) -> dict[str, KnowledgeCollection]:
    existing = {c.slug: c for c in (await session.scalars(select(KnowledgeCollection))).all()}
    for slug, name, description, visibility in COLLECTIONS:
        if slug not in existing:
            c = KnowledgeCollection(
                slug=slug, name=name, description=description, visibility=visibility
            )
            session.add(c)
            existing[slug] = c
    await session.flush()
    return existing


async def _collection(session: AsyncSession, slug: str) -> KnowledgeCollection:
    # The four collections are fixed; create them on first use.
    c = (await ensure_collections(session)).get(slug)
    if c is None:
        raise NotFoundError("Collection not found.")
    return c


# --- Overview and documents -----------------------------------------------------------------


async def overview(session: AsyncSession) -> KnowledgeOverview:
    await ensure_collections(session)
    await session.commit()
    model = get_embedder().model
    collections = (
        await session.scalars(select(KnowledgeCollection).order_by(KnowledgeCollection.created_at))
    ).all()
    out: list[CollectionOut] = []
    for c in collections:
        rows = (
            await session.execute(
                select(
                    SourceDocument.status,
                    func.count(),
                    func.coalesce(func.sum(SourceDocument.chunk_count), 0),
                    func.coalesce(func.sum(SourceDocument.token_count), 0),
                )
                .where(SourceDocument.collection_id == c.id)
                .group_by(SourceDocument.status)
            )
        ).all()
        by_status = {s: n for s, n, _, _ in rows}
        stale = await session.scalar(
            select(func.count()).where(
                SourceDocument.collection_id == c.id,
                SourceDocument.status == DocumentStatus.READY,
                SourceDocument.embedding_model != model,
            )
        )
        out.append(
            CollectionOut(
                id=c.id,
                slug=c.slug,
                name=c.name,
                description=c.description,
                visibility=c.visibility,
                documents=sum(by_status.values()),
                by_status=by_status,
                chunks=sum(int(ch) for _, _, ch, _ in rows),
                tokens=sum(int(t) for *_, t in rows),
                needs_reembedding=stale or 0,
            )
        )
    s = get_settings()
    return KnowledgeOverview(
        embedding_model=model,
        rerank_model=s.rerank_model if s.voyage_api_key else None,
        voyage_configured=bool(s.voyage_api_key),
        collections=out,
    )


async def _latest_job(session: AsyncSession, document_id: uuid.UUID) -> JobOut | None:
    job = await session.scalar(
        select(IngestionJob)
        .where(IngestionJob.document_id == document_id)
        .order_by(IngestionJob.created_at.desc())
        .limit(1)
    )
    if job is None:
        return None
    return JobOut(
        status=job.status,
        steps=[JobStep(**s) for s in job.steps],
        redactions=job.redactions,
        error=job.error,
        started_at=job.started_at,
        finished_at=job.finished_at,
    )


async def _doc_out(session: AsyncSession, d: SourceDocument, slug: str) -> KnowledgeDocumentOut:
    return KnowledgeDocumentOut(
        id=d.id,
        collection=slug,
        title=d.title,
        filename=d.filename,
        content_type=d.content_type,
        size_bytes=d.size_bytes,
        status=d.status,
        error=d.error,
        chunk_count=d.chunk_count,
        token_count=d.token_count,
        embedding_model=d.embedding_model,
        created_at=d.created_at,
        ready_at=d.ready_at,
        job=await _latest_job(session, d.id),
    )


def _not_private(c: KnowledgeCollection) -> None:
    if c.visibility != Visibility.EVERYONE:
        # Admins see counts for patient documents, never their titles or text.
        raise PermissionDeniedError(
            "Patient documents are private to the patient and their doctors."
        )


async def list_documents(session: AsyncSession, slug: str) -> list[KnowledgeDocumentOut]:
    c = await _collection(session, slug)
    _not_private(c)
    docs = (
        await session.scalars(
            select(SourceDocument)
            .where(SourceDocument.collection_id == c.id)
            .order_by(SourceDocument.created_at.desc())
        )
    ).all()
    return [await _doc_out(session, d, c.slug) for d in docs]


async def _public_doc(
    session: AsyncSession, document_id: uuid.UUID
) -> tuple[SourceDocument, KnowledgeCollection]:
    d = await session.get(SourceDocument, document_id)
    if d is None:
        raise NotFoundError("Document not found.")
    c = await session.get(KnowledgeCollection, d.collection_id)
    assert c is not None
    _not_private(c)
    return d, c


async def get_document(session: AsyncSession, document_id: uuid.UUID) -> KnowledgeDocumentOut:
    d, c = await _public_doc(session, document_id)
    return await _doc_out(session, d, c.slug)


async def upload(
    session: AsyncSession, user: User, file: UploadFile, slug: str, title: str | None
) -> KnowledgeDocumentOut:
    settings = get_settings()
    c = await _collection(session, slug)
    _not_private(c)
    filename = (file.filename or "document")[:255]
    content_type = content_type_for(filename, file.content_type)
    if content_type not in TEXT_TYPES and content_type != PDF_TYPE:
        raise AppError("Upload a PDF, Markdown (.md) or text (.txt) file.", code="unsupported_type")
    data = await file.read(settings.max_upload_bytes + 1)
    if not data:
        raise AppError("The file is empty.", code="empty_file")
    if len(data) > settings.max_upload_bytes:
        raise AppError(
            f"Files can be up to {settings.max_upload_bytes // (1024 * 1024)} MB.",
            code="file_too_large",
        )
    checksum = hashlib.sha256(data).hexdigest()
    dup = await session.scalar(
        select(SourceDocument).where(
            SourceDocument.collection_id == c.id, SourceDocument.checksum == checksum
        )
    )
    if dup is not None:
        raise ConflictError(
            f"This file is already in the collection as “{dup.title}”.", code="duplicate"
        )
    doc = await add_source(session, c, data, filename, content_type, title, uploaded_by=user.id)
    await session.commit()
    enqueue_ingest(doc.id)
    return await _doc_out(session, doc, c.slug)


async def add_source(
    session: AsyncSession,
    collection: KnowledgeCollection,
    data: bytes,
    filename: str,
    content_type: str,
    title: str | None,
    *,
    uploaded_by: uuid.UUID | None = None,
    source_key: str | None = None,
) -> SourceDocument:
    """Stores the file and creates its row (queued). The caller commits and starts ingestion."""
    key = f"knowledge/{collection.slug}/{uuid.uuid4()}"
    await asyncio.to_thread(
        get_storage().put_object,
        get_settings().s3_bucket,
        key,
        io.BytesIO(data),
        len(data),
        content_type=content_type,
    )
    doc = SourceDocument(
        collection_id=collection.id,
        title=(title or "").strip() or title_from(filename),
        filename=filename,
        content_type=content_type,
        size_bytes=len(data),
        object_key=key,
        checksum=hashlib.sha256(data).hexdigest(),
        source_key=source_key,
        uploaded_by=uploaded_by,
        status=DocumentStatus.QUEUED,
    )
    session.add(doc)
    await session.flush()
    return doc


def title_from(filename: str) -> str:
    stem = filename.rsplit(".", 1)[0].replace("_", " ").replace("-", " ").strip()
    return stem[:1].upper() + stem[1:] if stem else "Untitled"


async def reingest(session: AsyncSession, document_id: uuid.UUID) -> KnowledgeDocumentOut:
    d, c = await _public_doc(session, document_id)
    if d.status in (DocumentStatus.QUEUED, DocumentStatus.PROCESSING):
        raise ConflictError("This document is already being processed.", code="busy")
    d.status = DocumentStatus.QUEUED
    d.error = None
    await session.commit()
    enqueue_ingest(d.id)
    return await _doc_out(session, d, c.slug)


async def delete_document(session: AsyncSession, document_id: uuid.UUID) -> None:
    d, _ = await _public_doc(session, document_id)
    key = d.object_key
    await session.execute(delete(SourceDocument).where(SourceDocument.id == d.id))
    await session.commit()
    with contextlib.suppress(Exception):
        await asyncio.to_thread(get_storage().remove_object, get_settings().s3_bucket, key)


async def add_patient_report(session: AsyncSession, user: User, upload_row: Document) -> None:
    """A patient uploaded a report: make it searchable for them and their doctors."""
    patient = await session.scalar(select(Patient).where(Patient.user_id == user.id))
    if patient is None:
        return
    cols = await ensure_collections(session)
    c = cols[PATIENT_DOCS]
    content_type = content_type_for(upload_row.filename, upload_row.content_type)
    doc = SourceDocument(
        collection_id=c.id,
        title=title_from(upload_row.filename),
        filename=upload_row.filename,
        content_type=content_type,
        size_bytes=upload_row.size_bytes,
        object_key=upload_row.object_key,
        checksum=hashlib.sha256(upload_row.object_key.encode()).hexdigest(),
        patient_id=patient.id,
        upload_id=upload_row.id,
        uploaded_by=user.id,
        status=DocumentStatus.QUEUED,
    )
    if content_type.startswith("image/"):
        doc.status = DocumentStatus.UNSUPPORTED
        doc.error = "Photos need text recognition, which isn't set up yet."
    session.add(doc)
    await session.commit()
    if doc.status == DocumentStatus.QUEUED:
        enqueue_ingest(doc.id)


# --- Search ---------------------------------------------------------------------------------


async def scope_for(
    session: AsyncSession, user: User, slugs: list[str] | None
) -> tuple[Scope, list[str]]:
    """Public collections for everyone; patient documents for the patient and their doctors."""
    wanted = set(slugs) if slugs else None
    public = await public_collections(
        session, [s for s in slugs if s != PATIENT_DOCS] if slugs else None
    )
    scope = Scope(collection_ids=[c.id for c in public])
    searched = [c.slug for c in public]
    if wanted is None or PATIENT_DOCS in wanted:
        patient_ids: list[uuid.UUID] = []
        if user.role == Role.PATIENT:
            p = await session.scalar(select(Patient.id).where(Patient.user_id == user.id))
            patient_ids = [p] if p else []
        elif user.role == Role.DOCTOR:
            from app.modules.clinical.service import CARE_STATUSES
            from app.modules.practitioners.models import Practitioner, VerificationStatus
            from app.modules.scheduling.models import Appointment

            doctor = await session.scalar(
                select(Practitioner).where(Practitioner.user_id == user.id)
            )
            if doctor is not None and doctor.verification_status == VerificationStatus.APPROVED:
                patient_ids = list(
                    (
                        await session.scalars(
                            select(Appointment.patient_id)
                            .where(
                                Appointment.practitioner_id == doctor.id,
                                Appointment.status.in_(CARE_STATUSES),
                            )
                            .distinct()
                        )
                    ).all()
                )
        if patient_ids:
            pc = await session.scalar(
                select(KnowledgeCollection).where(KnowledgeCollection.slug == PATIENT_DOCS)
            )
            if pc is not None:
                scope.patient_ids = patient_ids
                scope.patient_collection_id = pc.id
                searched.append(PATIENT_DOCS)
    return scope, searched


async def search(session: AsyncSession, user: User, data: SearchIn) -> SearchOut:
    scope, searched = await scope_for(session, user, data.collections)
    r = await retrieve(session, scope, data.query.strip(), k=data.k, use_rerank=data.rerank)
    hits = [
        SearchHit(
            rank=i + 1,
            chunk_id=c.chunk.id,
            document_id=c.document.id,
            document_title=c.document.title,
            collection=c.collection_slug,
            heading_path=c.chunk.heading_path,
            page=c.chunk.page,
            text=c.chunk.text,
            score=round(c.rerank_score if c.rerank_score is not None else c.fused_score, 4),
            rerank_score=round(c.rerank_score, 4) if c.rerank_score is not None else None,
            vector_rank=c.vector_rank,
            keyword_rank=c.keyword_rank,
        )
        for i, c in enumerate(r.final[: data.k])
    ]
    return SearchOut(
        query=r.query,
        hits=hits,
        reranked=r.reranked is not None,
        embedding_model=r.embedding_model,
        searched=searched,
        timings_ms=r.timings_ms,
    )


# --- Evaluation -----------------------------------------------------------------------------


def _run_out(run: EvalRun, with_results: bool = True) -> EvalRunOut:
    return EvalRunOut(
        id=run.id,
        status=run.status,
        kind=run.kind,
        k=run.k,
        embedding_model=run.embedding_model,
        rerank_model=run.rerank_model,
        metrics=run.metrics,
        results=run.results if with_results else [],
        error=run.error,
        created_at=run.created_at,
        finished_at=run.finished_at,
    )


async def eval_sets(session: AsyncSession) -> list[EvalSetOut]:
    rows = (
        await session.execute(
            select(EvalSet, KnowledgeCollection)
            .join(KnowledgeCollection, KnowledgeCollection.id == EvalSet.collection_id)
            .order_by(EvalSet.name)
        )
    ).all()
    out: list[EvalSetOut] = []
    for s, c in rows:
        runs = (
            await session.scalars(
                select(EvalRun)
                .where(EvalRun.set_id == s.id, EvalRun.kind == "retrieval")
                .order_by(EvalRun.created_at.desc())
                .limit(2)
            )
        ).all()
        answer_run = await session.scalar(
            select(EvalRun)
            .where(EvalRun.set_id == s.id, EvalRun.kind == "answers")
            .order_by(EvalRun.created_at.desc())
            .limit(1)
        )
        out.append(
            EvalSetOut(
                id=s.id,
                name=s.name,
                collection=c.slug,
                collection_name=c.name,
                questions=len(s.questions),
                latest_run=_run_out(runs[0]) if runs else None,
                previous_run=_run_out(runs[1], with_results=False) if len(runs) > 1 else None,
                answer_run=_run_out(answer_run) if answer_run else None,
            )
        )
    return out


async def start_eval(session: AsyncSession, set_id: uuid.UUID) -> EvalRunOut:
    s = await session.get(EvalSet, set_id)
    if s is None:
        raise NotFoundError("Evaluation set not found.")
    busy = await session.scalar(
        select(EvalRun).where(
            EvalRun.set_id == s.id,
            EvalRun.kind == "retrieval",
            EvalRun.status.in_(("queued", "running")),
        )
    )
    if busy is not None:
        return _run_out(busy)
    run = EvalRun(set_id=s.id, status="queued", k=5)
    session.add(run)
    await session.commit()
    await session.refresh(run)
    enqueue_eval(run.id)
    return _run_out(run)


async def get_run(session: AsyncSession, run_id: uuid.UUID) -> EvalRunOut:
    run = await session.get(EvalRun, run_id)
    if run is None:
        raise NotFoundError("Run not found.")
    return _run_out(run)


# --- Pictures for library documents -------------------------------------------------------


def image_credit(doc: SourceDocument) -> str | None:
    if not doc.image_credit and not doc.image_license:
        return None
    return "Image: " + ", ".join(p for p in (doc.image_credit, doc.image_license) if p)
