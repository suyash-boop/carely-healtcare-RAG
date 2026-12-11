"""Answer evaluation: run every question in an evaluation set through the whole assistant
(router, search, answer, verifier) and record how it did.

Per question: did it answer or abstain, did the verifier accept it, did it cite the
document that holds the answer, and what it cost. This calls Claude, so it costs money;
it runs only when an admin starts it, and it stops if the daily spending cap is reached.
"""

import time
import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.modules.assistant import graph
from app.modules.assistant.llm import get_brain
from app.modules.assistant.models import LlmUsage, MessageKind
from app.modules.assistant.service import spent_today
from app.modules.identity.models import Role, User
from app.modules.knowledge.models import EvalRun, EvalSet, SourceDocument


async def _noop(_: dict) -> None:
    return None


def summarise(rows: list[dict]) -> dict:
    n = len(rows) or 1
    answered = [r for r in rows if r["kind"] == MessageKind.ANSWER]
    a = len(answered) or 1
    return {
        "questions": len(rows),
        "answered": round(len(answered) / n, 3),
        "abstained": round(sum(1 for r in rows if r["kind"] == MessageKind.ABSTAIN) / n, 3),
        "verified_first_time": round(sum(1 for r in answered if r["attempts"] == 1) / a, 3),
        "cited_expected": round(sum(1 for r in answered if r["cited_expected"]) / a, 3),
        "sentences_removed": sum(r["removed"] for r in answered),
        "cost_usd": round(sum(r["cost_usd"] for r in rows), 4),
        "avg_latency_ms": round(sum(r["latency_ms"] for r in rows) / n),
    }


async def run(session: AsyncSession, run_id: uuid.UUID) -> None:
    ev = await session.get(EvalRun, run_id)
    if ev is None:
        return
    eval_set = await session.get(EvalSet, ev.set_id)
    assert eval_set is not None
    ev.status = "running"
    ev.started_at = datetime.now(UTC)
    await session.commit()

    try:
        brain = get_brain()
        # Questions run as an admin: public collections only, no patient records.
        admin = await session.scalar(select(User).where(User.role == Role.ADMIN).limit(1))
        assert admin is not None
        keys = [q["expected"] for q in eval_set.questions]
        docs = dict(
            (
                await session.execute(
                    select(SourceDocument.source_key, SourceDocument.id).where(
                        SourceDocument.source_key.in_(keys)
                    )
                )
            ).all()
        )
        rows: list[dict] = []
        stopped = None
        for q in eval_set.questions:
            if await spent_today(session) >= get_settings().claude_daily_budget_usd:
                stopped = "Stopped early: the daily spending cap was reached."
                break
            started = time.perf_counter()
            ctx = graph.Ctx(
                db=session,
                user=admin,
                patient=None,
                brain=brain,
                message=q["question"],
                history=[],
                emit=_noop,
            )
            await graph.run(ctx)
            for u in ctx.usages:
                session.add(
                    LlmUsage(
                        step=u.step,
                        model=u.model,
                        input_tokens=u.input_tokens + u.cache_write_tokens,
                        output_tokens=u.output_tokens,
                        cache_read_tokens=u.cache_read_tokens,
                        cost_usd=u.cost_usd,
                    )
                )
            await session.commit()
            expected = str(docs.get(q["expected"])) if q["expected"] in docs else None
            cited = set(ctx.meta.get("citations", []))
            cited_docs = {s.document_id for s in ctx.sources if s.label in cited and s.document_id}
            rows.append(
                {
                    "question": q["question"],
                    "kind": ctx.kind,
                    "answer": ctx.content,
                    "attempts": ctx.attempts,
                    "verdicts": [v.verdict for v, _ in ctx.verdicts],
                    "cited_expected": expected is not None and expected in cited_docs,
                    "removed": int(ctx.meta.get("removed_sentences", 0)),
                    "cost_usd": round(sum(u.cost_usd for u in ctx.usages), 5),
                    "latency_ms": round((time.perf_counter() - started) * 1000),
                }
            )
        ev.metrics = {"answers": summarise(rows)}
        ev.results = rows
        ev.embedding_model = get_settings().answer_model
        ev.rerank_model = get_settings().verifier_model
        ev.status = "done"
        ev.error = stopped
    except Exception as exc:
        await session.rollback()
        ev = await session.get(EvalRun, run_id)
        assert ev is not None
        ev.status = "failed"
        ev.error = f"{type(exc).__name__}: {exc}"[:500]
    ev.finished_at = datetime.now(UTC)
    await session.commit()
