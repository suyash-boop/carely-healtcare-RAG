"""Hybrid retrieval: vector search and full-text search over the chunks a person may see,
merged with reciprocal rank fusion, then reordered by the Voyage reranker.

Every result carries its source (document, heading path, page) so answers can cite it.
"""

import re
import time
import uuid
from dataclasses import dataclass, field

from sqlalchemy import and_, func, literal_column, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.modules.knowledge.embeddings import get_embedder, rerank
from app.modules.knowledge.models import Chunk, KnowledgeCollection, SourceDocument, Visibility

RRF_K = 60


@dataclass
class Scope:
    """What a search may look at: whole collections, plus specific patients' documents."""

    collection_ids: list[uuid.UUID]
    patient_ids: list[uuid.UUID] = field(default_factory=list)
    patient_collection_id: uuid.UUID | None = None


@dataclass
class Candidate:
    chunk: Chunk
    document: SourceDocument
    collection_slug: str
    vector_rank: int | None = None
    keyword_rank: int | None = None
    fused_score: float = 0.0
    rerank_score: float | None = None


@dataclass
class Retrieval:
    query: str
    vector: list[uuid.UUID]
    keyword: list[uuid.UUID]
    fused: list[Candidate]
    reranked: list[Candidate] | None
    embedding_model: str
    timings_ms: dict[str, int]

    @property
    def final(self) -> list[Candidate]:
        return self.reranked if self.reranked is not None else self.fused


_WORD = re.compile(r"[A-Za-z0-9]+")


def keyword_query(query: str) -> str | None:
    """Words joined with OR, so a natural question still matches documents that share some of
    its words; ts_rank_cd ranks the ones sharing more higher. Stop words are dropped by
    Postgres."""
    words = [w.lower() for w in _WORD.findall(query) if len(w) > 1]
    if not words:
        return None
    return " | ".join(dict.fromkeys(words))


async def public_collections(
    session: AsyncSession, slugs: list[str] | None = None
) -> list[KnowledgeCollection]:
    q = select(KnowledgeCollection).where(KnowledgeCollection.visibility == Visibility.EVERYONE)
    if slugs:
        q = q.where(KnowledgeCollection.slug.in_(slugs))
    return list((await session.scalars(q)).all())


def _scope_filter(scope: Scope, model: str):  # type: ignore[no-untyped-def]
    allowed = [Chunk.collection_id.in_(scope.collection_ids)] if scope.collection_ids else []
    if scope.patient_ids and scope.patient_collection_id:
        allowed.append(
            and_(
                Chunk.collection_id == scope.patient_collection_id,
                Chunk.patient_id.in_(scope.patient_ids),
            )
        )
    if not allowed:
        return None
    return and_(or_(*allowed), Chunk.embedding_model == model)


async def retrieve(
    session: AsyncSession,
    scope: Scope,
    query: str,
    k: int = 5,
    use_rerank: bool = True,
    query_vector: list[float] | None = None,
) -> Retrieval:
    settings = get_settings()
    embedder = get_embedder()
    timings: dict[str, int] = {}
    where = _scope_filter(scope, embedder.model)
    if where is None:
        return Retrieval(query, [], [], [], None, embedder.model, timings)

    t = time.perf_counter()
    if query_vector is not None:
        qvec = query_vector
    else:
        [qvec] = await embedder.embed([query], "query")
        timings["embed"] = round((time.perf_counter() - t) * 1000)

    t = time.perf_counter()
    distance = Chunk.embedding.cosine_distance(qvec)
    vector_ids = list(
        (
            await session.scalars(
                select(Chunk.id)
                .where(where)
                .order_by(distance)
                .limit(settings.retrieval_candidates)
            )
        ).all()
    )
    timings["vector"] = round((time.perf_counter() - t) * 1000)

    t = time.perf_counter()
    keyword_ids: list[uuid.UUID] = []
    tsq_text = keyword_query(query)
    if tsq_text:
        tsq = func.to_tsquery(literal_column("'english'::regconfig"), tsq_text)
        rank = func.ts_rank_cd(Chunk.tsv, tsq)
        keyword_ids = list(
            (
                await session.scalars(
                    select(Chunk.id)
                    .where(where, Chunk.tsv.op("@@")(tsq))
                    .order_by(rank.desc())
                    .limit(settings.retrieval_candidates)
                )
            ).all()
        )
    timings["keyword"] = round((time.perf_counter() - t) * 1000)

    # Reciprocal rank fusion.
    scores: dict[uuid.UUID, float] = {}
    for ranked in (vector_ids, keyword_ids):
        for i, cid in enumerate(ranked):
            scores[cid] = scores.get(cid, 0.0) + 1.0 / (RRF_K + i + 1)
    fused_ids = sorted(scores, key=lambda c: scores[c], reverse=True)[: settings.rerank_candidates]

    rows = (
        await session.execute(
            select(Chunk, SourceDocument, KnowledgeCollection.slug)
            .join(SourceDocument, SourceDocument.id == Chunk.document_id)
            .join(KnowledgeCollection, KnowledgeCollection.id == Chunk.collection_id)
            .where(Chunk.id.in_(fused_ids))
        )
    ).all()
    by_id = {c.id: (c, d, slug) for c, d, slug in rows}
    vrank = {cid: i + 1 for i, cid in enumerate(vector_ids)}
    krank = {cid: i + 1 for i, cid in enumerate(keyword_ids)}
    fused = [
        Candidate(
            chunk=by_id[cid][0],
            document=by_id[cid][1],
            collection_slug=by_id[cid][2],
            vector_rank=vrank.get(cid),
            keyword_rank=krank.get(cid),
            fused_score=scores[cid],
        )
        for cid in fused_ids
        if cid in by_id
    ]

    reranked: list[Candidate] | None = None
    if use_rerank and fused:
        t = time.perf_counter()
        results = await rerank(query, [passage(c) for c in fused], top_k=len(fused))
        timings["rerank"] = round((time.perf_counter() - t) * 1000)
        if results is not None:
            reranked = []
            for r in results:
                c = fused[r.index]
                c.rerank_score = r.score
                reranked.append(c)

    return Retrieval(
        query=query,
        vector=vector_ids,
        keyword=keyword_ids,
        fused=fused,
        reranked=reranked,
        embedding_model=embedder.model,
        timings_ms=timings,
    )


def passage(c: Candidate) -> str:
    where = " > ".join(x for x in (c.document.title, c.chunk.heading_path) if x)
    return f"{where}\n\n{c.chunk.text}"
