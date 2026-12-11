import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class JobStep(BaseModel):
    step: str
    at: datetime
    detail: str


class JobOut(BaseModel):
    status: str
    steps: list[JobStep]
    redactions: int
    error: str | None
    started_at: datetime | None
    finished_at: datetime | None


class KnowledgeDocumentOut(BaseModel):
    id: uuid.UUID
    collection: str
    title: str
    filename: str
    content_type: str
    size_bytes: int
    status: str
    error: str | None
    chunk_count: int
    token_count: int
    embedding_model: str | None
    created_at: datetime
    ready_at: datetime | None
    job: JobOut | None


class CollectionOut(BaseModel):
    id: uuid.UUID
    slug: str
    name: str
    description: str | None
    visibility: str
    documents: int
    by_status: dict[str, int]
    chunks: int
    tokens: int
    # Documents embedded with a different model than the one searches use now.
    needs_reembedding: int


class KnowledgeOverview(BaseModel):
    embedding_model: str
    rerank_model: str | None
    voyage_configured: bool
    collections: list[CollectionOut]


class SearchIn(BaseModel):
    query: str = Field(min_length=2, max_length=500)
    collections: list[str] | None = None
    k: int = Field(default=5, ge=1, le=20)
    rerank: bool = True


class SearchHit(BaseModel):
    rank: int
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    document_title: str
    collection: str
    heading_path: str | None
    page: int | None
    text: str
    score: float
    rerank_score: float | None
    vector_rank: int | None
    keyword_rank: int | None


class SearchOut(BaseModel):
    query: str
    hits: list[SearchHit]
    reranked: bool
    embedding_model: str
    searched: list[str]
    timings_ms: dict[str, int]


class EvalRunOut(BaseModel):
    id: uuid.UUID
    status: str
    kind: str
    k: int
    embedding_model: str | None
    rerank_model: str | None
    metrics: dict
    results: list[dict]
    error: str | None
    created_at: datetime
    finished_at: datetime | None


class EvalSetOut(BaseModel):
    id: uuid.UUID
    name: str
    collection: str
    collection_name: str
    questions: int
    latest_run: EvalRunOut | None
    previous_run: EvalRunOut | None
    answer_run: EvalRunOut | None
