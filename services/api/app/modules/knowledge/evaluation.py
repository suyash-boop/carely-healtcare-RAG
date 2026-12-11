"""Retrieval evaluation: for each question in a set, where does the document that answers it
rank? Scored four ways from the same search, so the value of each stage is visible:
vector only, keyword only, hybrid (fused), and hybrid + rerank.

Metrics are per document (the first chunk of the expected document counts):
- hit@1: the answer's document comes first.
- hit@k: it's in the top k (k=5, what the assistant will read).
- MRR: mean of 1/rank (0 when it isn't in the candidates at all).

Answer faithfulness (Ragas / DeepEval) is measured in Phase 6, once there are answers.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.modules.knowledge.embeddings import get_embedder
from app.modules.knowledge.models import (
    Chunk,
    EvalRun,
    EvalSet,
    KnowledgeCollection,
    SourceDocument,
)
from app.modules.knowledge.retrieval import Scope, retrieve

METHODS = ("vector", "keyword", "hybrid", "reranked")


def doc_rank(doc_ids_in_order: list[uuid.UUID], expected: uuid.UUID) -> int | None:
    """1-based rank of the first chunk belonging to the expected document."""
    seen: list[uuid.UUID] = []
    for d in doc_ids_in_order:
        if d not in seen:
            seen.append(d)
        if d == expected:
            return len(seen)
    return None


def summarise(ranks: list[int | None], k: int) -> dict[str, float]:
    n = len(ranks) or 1
    return {
        "hit_at_1": round(sum(1 for r in ranks if r == 1) / n, 3),
        "hit_at_k": round(sum(1 for r in ranks if r is not None and r <= k) / n, 3),
        "mrr": round(sum(1 / r for r in ranks if r) / n, 3),
    }


async def run(session: AsyncSession, run_id: uuid.UUID) -> None:
    ev = await session.get(EvalRun, run_id)
    if ev is None:
        return
    eval_set = await session.get(EvalSet, ev.set_id)
    assert eval_set is not None
    collection = await session.get(KnowledgeCollection, eval_set.collection_id)
    assert collection is not None
    ev.status = "running"
    ev.started_at = datetime.now(UTC)
    await session.commit()

    try:
        keys = [q["expected"] for q in eval_set.questions]
        docs = (
            await session.execute(
                select(SourceDocument.source_key, SourceDocument.id, SourceDocument.title).where(
                    SourceDocument.source_key.in_(keys)
                )
            )
        ).all()
        by_key = {k: (i, t) for k, i, t in docs}
        scope = Scope(collection_ids=[collection.id])

        # One embeddings request for every question (rate limits count requests).
        vectors = await get_embedder().embed([q["question"] for q in eval_set.questions], "query")

        ranks: dict[str, list[int | None]] = {m: [] for m in METHODS}
        results: list[dict] = []
        reranked_used = False
        model = None
        for q, vec in zip(eval_set.questions, vectors, strict=True):
            expected = by_key.get(q["expected"])
            r = await retrieve(
                session, scope, q["question"], k=ev.k, use_rerank=True, query_vector=vec
            )
            model = r.embedding_model
            chunk_doc = {c.chunk.id: c.document.id for c in r.fused}
            # Vector and keyword lists hold chunk ids; map those outside the fused set too.
            missing = [cid for cid in [*r.vector, *r.keyword] if cid not in chunk_doc]
            if missing:
                for cid, did in (
                    await session.execute(
                        select(Chunk.id, Chunk.document_id).where(Chunk.id.in_(missing))
                    )
                ).all():
                    chunk_doc[cid] = did
            orders = {
                "vector": [chunk_doc[c] for c in r.vector],
                "keyword": [chunk_doc[c] for c in r.keyword],
                "hybrid": [c.document.id for c in r.fused],
                "reranked": [c.document.id for c in (r.reranked or r.fused)],
            }
            reranked_used = reranked_used or r.reranked is not None
            row: dict = {
                "question": q["question"],
                "expected": expected[1] if expected else q["expected"],
                "top": r.final[0].document.title if r.final else None,
                "ranks": {},
            }
            for m in METHODS:
                rank = doc_rank(orders[m], expected[0]) if expected else None
                ranks[m].append(rank)
                row["ranks"][m] = rank
            results.append(row)

        ev.metrics = {m: summarise(ranks[m], ev.k) for m in METHODS}
        ev.metrics["questions"] = len(eval_set.questions)  # type: ignore[assignment]
        ev.results = results
        ev.embedding_model = model
        ev.rerank_model = get_settings().rerank_model if reranked_used else None
        ev.status = "done"
    except Exception as exc:
        await session.rollback()
        ev = await session.get(EvalRun, run_id)
        assert ev is not None
        ev.status = "failed"
        ev.error = f"{type(exc).__name__}: {exc}"[:500]
    ev.finished_at = datetime.now(UTC)
    await session.commit()
