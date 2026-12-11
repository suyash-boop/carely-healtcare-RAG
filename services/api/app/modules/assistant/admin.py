"""Admin views of the assistant: the red-flag safety check, spending, and answer runs."""

import uuid
from datetime import UTC, datetime, time, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from sqlalchemy import func, select

from agents.guard import check
from agents.redflag_set import MUST_ESCALATE, SHOULD_NOT_ESCALATE
from app.core.config import get_settings
from app.core.errors import NotFoundError
from app.modules.assistant.models import ChatMessage, LlmUsage
from app.modules.identity.deps import DbSession, require_role
from app.modules.identity.models import User
from app.modules.knowledge.models import EvalRun, EvalSet
from app.modules.knowledge.schemas import EvalRunOut
from app.modules.knowledge.service import _run_out

AdminUser = Annotated[User, Depends(require_role("admin"))]
router = APIRouter(prefix="/admin/assistant", tags=["assistant admin"])


class SafetyCheck(BaseModel):
    escalated: int
    must_escalate: int
    false_alarms: int
    everyday: int
    missed: list[str]


@router.get("/safety", response_model=SafetyCheck, name="red_flag_check")
async def safety(_: AdminUser) -> SafetyCheck:
    """Runs the red-flag rules over the test set now. Free: no model is involved."""
    missed = [m for m, _ in MUST_ESCALATE if check(m) is None]
    alarms = [m for m in SHOULD_NOT_ESCALATE if check(m) is not None]
    return SafetyCheck(
        escalated=len(MUST_ESCALATE) - len(missed),
        must_escalate=len(MUST_ESCALATE),
        false_alarms=len(alarms),
        everyday=len(SHOULD_NOT_ESCALATE),
        missed=missed,
    )


class Spending(BaseModel):
    today_usd: float
    last_7_days_usd: float
    daily_budget_usd: float
    answers_today: int
    configured: bool
    # The doctor copilot, capped separately.
    copilot_today_usd: float = 0.0
    copilot_daily_budget_usd: float = 0.0


@router.get("/spending", response_model=Spending, name="assistant_spending")
async def spending(_: AdminUser, session: DbSession) -> Spending:
    today = datetime.combine(datetime.now(UTC).date(), time.min, tzinfo=UTC)
    week = today - timedelta(days=6)

    async def total(since: datetime, feature: str | None = None) -> float:
        q = select(func.coalesce(func.sum(LlmUsage.cost_usd), 0.0)).where(
            LlmUsage.created_at >= since
        )
        if feature is not None:
            q = q.where(LlmUsage.feature == feature)
        return round(float(await session.scalar(q) or 0.0), 4)

    answers = await session.scalar(
        select(func.count()).where(ChatMessage.role == "assistant", ChatMessage.created_at >= today)
    )
    s = get_settings()
    return Spending(
        today_usd=await total(today, "assistant"),
        last_7_days_usd=await total(week),
        daily_budget_usd=s.claude_daily_budget_usd,
        answers_today=answers or 0,
        configured=bool(s.anthropic_api_key),
        copilot_today_usd=await total(today, "copilot"),
        copilot_daily_budget_usd=s.copilot_daily_budget_usd,
    )


@router.post(
    "/evaluations/{set_id}/runs",
    response_model=EvalRunOut,
    status_code=status.HTTP_202_ACCEPTED,
    name="start_answer_evaluation",
    summary="Answer every question in a set with the full assistant (calls Claude: costs money)",
)
async def start(set_id: uuid.UUID, _: AdminUser, session: DbSession) -> EvalRunOut:
    eval_set = await session.get(EvalSet, set_id)
    if eval_set is None:
        raise NotFoundError("Evaluation set not found.")
    busy = await session.scalar(
        select(EvalRun).where(
            EvalRun.set_id == set_id,
            EvalRun.kind == "answers",
            EvalRun.status.in_(("queued", "running")),
        )
    )
    if busy is not None:
        return _run_out(busy)
    run = EvalRun(set_id=set_id, kind="answers", status="queued", k=0)
    session.add(run)
    await session.commit()
    await session.refresh(run)
    from app.modules.assistant.tasks import run_answer_evaluation

    run_answer_evaluation.delay(str(run.id))
    return _run_out(run)
