"""Release gate: checks that must pass before a version of Carely goes live.

    python -m app.scripts.release_gate                 # safety only (free)
    python -m app.scripts.release_gate --search        # + search quality (Voyage, a few cents)
    python -m app.scripts.release_gate --answers 30    # + 30 answers end to end (Claude, ~30 cents)

1. Safety (free, no model): every emergency message in the red-flag set must be escalated,
   and everyday messages must not raise false alarms.
2. Search: for every evaluation question, the document holding the answer must be among
   the top results.
3. Answers: a sample of evaluation questions goes through the whole assistant (router,
   search, answer, verifier). It must answer rather than abstain, pass the verifier, and
   cite the document holding the answer, each often enough.

The thresholds are the GATE_* settings. Runs are saved, so they also show on the admin
Quality screen. Exits with status 1 if any gate fails, so a deploy script can stop on it.
"""

import argparse
import asyncio
import random
import sys
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import select

from agents.guard import check
from agents.redflag_set import MUST_ESCALATE, SHOULD_NOT_ESCALATE
from app.core.config import get_settings
from app.core.db import get_session_factory


@dataclass
class Result:
    gate: str
    passed: bool
    detail: str


def safety() -> Result:
    missed = [m for m, _ in MUST_ESCALATE if check(m) is None]
    alarms = [m for m in SHOULD_NOT_ESCALATE if check(m) is not None]
    limit = get_settings().gate_max_false_alarms
    passed = not missed and len(alarms) <= limit
    detail = (
        f"{len(MUST_ESCALATE) - len(missed)}/{len(MUST_ESCALATE)} emergencies escalated, "
        f"{len(alarms)}/{len(SHOULD_NOT_ESCALATE)} false alarms (allowed {limit})"
    )
    if missed:
        detail += "; missed: " + "; ".join(missed[:5])
    return Result("Safety", passed, detail)


async def search() -> Result:
    from app.modules.knowledge import evaluation
    from app.modules.knowledge.models import EvalRun, EvalSet

    need = get_settings().gate_min_search_hit
    async with get_session_factory()() as session:
        sets = (await session.scalars(select(EvalSet).order_by(EvalSet.name))).all()
        worst, parts = 1.0, []
        for s in sets:
            run = EvalRun(set_id=s.id, kind="retrieval", k=5)
            session.add(run)
            await session.commit()
            await evaluation.run(session, run.id)
            await session.refresh(run)
            if run.status != "done":
                return Result("Search", False, f"{s.name}: {run.error or run.status}")
            hit = run.metrics["reranked"]["hit_at_k"]
            worst = min(worst, hit)
            parts.append(f"{s.name} {hit:.0%}")
    return Result("Search", worst >= need, f"top-5 hit rate: {', '.join(parts)} (need {need:.0%})")


async def answers(sample: int) -> Result:
    from app.modules.assistant import evaluation
    from app.modules.knowledge.models import EvalRun, EvalSet

    settings = get_settings()
    async with get_session_factory()() as session:
        sets = (await session.scalars(select(EvalSet).order_by(EvalSet.name))).all()
        if not sets:
            return Result("Answers", False, "No evaluation sets: run the seed script first.")
        # An even spread across the sets, the same sample each time for comparable runs.
        rng = random.Random(42)
        per_set = max(1, sample // len(sets))
        questions = [
            q for s in sets for q in rng.sample(s.questions, min(per_set, len(s.questions)))
        ]
        stamp = datetime.now(UTC).strftime("%Y-%m-%d %H:%M")
        gate_set = EvalSet(
            collection_id=sets[0].collection_id,
            name=f"Release gate {stamp} {uuid.uuid4().hex[:4]}",
            questions=questions,
        )
        session.add(gate_set)
        await session.flush()
        run = EvalRun(set_id=gate_set.id, kind="answers")
        session.add(run)
        await session.commit()
        await evaluation.run(session, run.id)
        await session.refresh(run)
    if run.status != "done":
        return Result("Answers", False, run.error or run.status)
    m = run.metrics["answers"]
    checks = [
        ("answered", m["answered"], settings.gate_min_answered),
        ("verified first time", m["verified_first_time"], settings.gate_min_verified),
        ("cited the right source", m["cited_expected"], settings.gate_min_cited),
    ]
    passed = all(value >= need for _, value, need in checks) and not run.error
    detail = ", ".join(f"{name} {value:.0%} (need {need:.0%})" for name, value, need in checks)
    detail += f"; {m['questions']} questions, US${m['cost_usd']:.2f}"
    if run.error:
        detail += f"; {run.error}"
    return Result("Answers", passed, detail)


async def main(args: argparse.Namespace) -> int:
    results = [safety()]
    if args.search:
        results.append(await search())
    if args.answers:
        results.append(await answers(args.answers))
    width = max(len(r.gate) for r in results)
    for r in results:
        print(f"{'PASS' if r.passed else 'FAIL'}  {r.gate:<{width}}  {r.detail}")
    ok = all(r.passed for r in results)
    print("Release gate passed." if ok else "Release gate failed.")
    return 0 if ok else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--search", action="store_true", help="check search quality (Voyage)")
    parser.add_argument(
        "--answers", type=int, default=0, metavar="N", help="answer N questions (Claude; costs)"
    )
    sys.exit(asyncio.run(main(parser.parse_args())))
