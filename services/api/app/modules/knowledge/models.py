"""The knowledge base: collections of source documents, split into chunks with embeddings
for hybrid (vector + full-text) search, plus ingestion jobs and retrieval evaluations.

Collections:
- guidelines, drugs, hospital: visible to everyone who is signed in.
- patient_docs: a patient's own uploaded reports, searchable only by that patient and the
  doctors they've booked with. Their text is redacted before it is stored or embedded.
"""

import uuid
from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import BigInteger, Computed, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.config import get_settings
from app.core.db import Base, Timestamps, UUIDPrimaryKey

EMBEDDING_DIMENSIONS = get_settings().embedding_dimensions


class Visibility:
    EVERYONE = "everyone"
    PATIENT = "patient"  # the patient and their care team


class DocumentStatus:
    QUEUED = "queued"
    PROCESSING = "processing"
    READY = "ready"
    FAILED = "failed"
    UNSUPPORTED = "unsupported"


class KnowledgeCollection(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "knowledge_collections"

    slug: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[str | None] = mapped_column(String(300))
    visibility: Mapped[str] = mapped_column(String(20), default=Visibility.EVERYONE, nullable=False)


class SourceDocument(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "source_documents"

    collection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("knowledge_collections.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    object_key: Mapped[str] = mapped_column(String(300), nullable=False)
    checksum: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    # Stable name for sample documents, so evaluation questions can point at them.
    source_key: Mapped[str | None] = mapped_column(String(120), unique=True)

    # Patient documents only: whose it is, and the uploaded file it came from.
    patient_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), index=True
    )
    upload_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), unique=True
    )
    uploaded_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )

    status: Mapped[str] = mapped_column(String(20), default=DocumentStatus.QUEUED, nullable=False)
    error: Mapped[str | None] = mapped_column(String(500))
    chunk_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    token_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    embedding_model: Mapped[str | None] = mapped_column(String(60))
    ready_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # A picture shown with answers that cite this document (library documents only), with
    # its credit: freely licensed images need the author and licence shown.
    # Loaded by the app straight from where it is published (e.g. Wikimedia Commons).
    image_url: Mapped[str | None] = mapped_column(String(500))
    image_alt: Mapped[str | None] = mapped_column(String(300))
    image_credit: Mapped[str | None] = mapped_column(String(300))
    image_license: Mapped[str | None] = mapped_column(String(60))
    image_license_url: Mapped[str | None] = mapped_column(String(300))
    image_source_url: Mapped[str | None] = mapped_column(String(500))


class Chunk(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "chunks"
    __table_args__ = (
        Index("ix_chunks_tsv", "tsv", postgresql_using="gin"),
        Index(
            "ix_chunks_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )

    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("source_documents.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    collection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("knowledge_collections.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    patient_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), index=True
    )
    ordinal: Mapped[int] = mapped_column(Integer, nullable=False)
    heading_path: Mapped[str | None] = mapped_column(String(400))
    page: Mapped[int | None] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    token_count: Mapped[int] = mapped_column(Integer, nullable=False)
    embedding_model: Mapped[str] = mapped_column(String(60), index=True, nullable=False)
    embedding: Mapped[list[float]] = mapped_column(Vector(EMBEDDING_DIMENSIONS), nullable=False)
    tsv: Mapped[str] = mapped_column(
        TSVECTOR,
        Computed(
            "to_tsvector('english', coalesce(heading_path, '') || ' ' || text)", persisted=True
        ),
    )


class IngestionJob(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "ingestion_jobs"

    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("source_documents.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(20), default="queued", nullable=False)
    # [{"step": "parsed", "at": iso, "detail": "12 sections"}, ...]
    steps: Mapped[list[dict]] = mapped_column(JSONB, default=list, nullable=False)
    redactions: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    error: Mapped[str | None] = mapped_column(String(500))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class EvalSet(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "eval_sets"

    collection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("knowledge_collections.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    # [{"question": "...", "expected": "hospital/visiting-hours", "heading": "optional"}, ...]
    questions: Mapped[list[dict]] = mapped_column(JSONB, default=list, nullable=False)


class EvalRun(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "eval_runs"

    set_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("eval_sets.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(20), default="queued", nullable=False)
    # "retrieval": where the answering document ranks. "answers": the whole assistant
    # answers each question (uses Claude, so it costs money).
    kind: Mapped[str] = mapped_column(
        String(20), default="retrieval", server_default="retrieval", nullable=False
    )
    embedding_model: Mapped[str | None] = mapped_column(String(60))
    rerank_model: Mapped[str | None] = mapped_column(String(60))
    k: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    # {"reranked": {"hit_at_1": .., "hit_at_k": .., "mrr": ..}, "hybrid": {...}, ...}
    metrics: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    # One entry per question: what came first and where the expected source ranked.
    results: Mapped[list[dict]] = mapped_column(JSONB, default=list, nullable=False)
    error: Mapped[str | None] = mapped_column(String(500))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
