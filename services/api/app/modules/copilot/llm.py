"""The copilot's Claude calls: summaries, prescription checks and drafts.

All return structured output, so the app can show each point with its sources. Sonnet 5.5
does the work; Opus 5.5 writes summaries of long histories. Usage is returned with every
call so it's costed against the copilot's own daily cap.
"""

import time
from functools import lru_cache
from typing import Literal, Protocol, TypeVar

import anthropic
from pydantic import BaseModel, Field

from agents import prompts
from app.core.config import get_settings
from app.modules.assistant.llm import FALLBACK_BETA, Usage, _usage


class Point(BaseModel):
    text: str
    cites: list[str] = Field(description="Record labels such as R1, R2")


class Section(BaseModel):
    title: str
    points: list[Point]


class SummaryDraft(BaseModel):
    headline: str
    sections: list[Section]
    watch_outs: list[Point]


class RxWarning(BaseModel):
    severity: Literal["serious", "caution"]
    kind: Literal["allergy", "interaction", "duplicate", "condition", "dose", "other"]
    medicines: list[str]
    message: str
    cites: list[str]


class RxCheckDraft(BaseModel):
    warnings: list[RxWarning]


class VisitDraft(BaseModel):
    diagnosis: str | None
    advice: str
    summary: str


class TextDraft(BaseModel):
    text: str
    cites: list[str]


class CopilotUnavailable(Exception):
    """Claude isn't configured, or the copilot's daily cap is reached."""


class CopilotBrain(Protocol):
    async def summarize(self, material: str, long: bool) -> tuple[SummaryDraft, Usage]: ...

    async def check_prescription(self, material: str) -> tuple[RxCheckDraft, Usage]: ...

    async def draft_visit(self, material: str) -> tuple[VisitDraft, Usage]: ...

    async def draft_text(
        self, kind: Literal["handover", "reply"], material: str
    ) -> tuple[TextDraft, Usage]: ...


T = TypeVar("T", bound=BaseModel)


class ClaudeCopilot:
    def __init__(self) -> None:
        s = get_settings()
        headers = (
            {"anthropic-workspace-id": s.anthropic_workspace_id}
            if s.anthropic_workspace_id
            else None
        )
        self.client = anthropic.AsyncAnthropic(
            api_key=s.anthropic_api_key or None, default_headers=headers, max_retries=2
        )
        self.s = s

    async def _parse(
        self, step: str, model: str, system: str, material: str, out: type[T]
    ) -> tuple[T, Usage]:
        started = time.perf_counter()
        res = await self.client.beta.messages.parse(
            model=model,
            max_tokens=16000,
            system=system,
            output_config={"effort": self.s.copilot_effort},
            output_format=out,
            betas=[FALLBACK_BETA],
            fallbacks="default",
            messages=[{"role": "user", "content": material}],
        )
        usage = _usage(step, res.model or model, res, started)
        if res.stop_reason == "refusal" or res.parsed_output is None:
            raise CopilotUnavailable("The copilot couldn't do this one. Try again later.")
        return res.parsed_output, usage

    async def summarize(self, material: str, long: bool) -> tuple[SummaryDraft, Usage]:
        model = self.s.copilot_long_model if long else self.s.copilot_model
        return await self._parse("summary", model, prompts.COPILOT_SUMMARY, material, SummaryDraft)

    async def check_prescription(self, material: str) -> tuple[RxCheckDraft, Usage]:
        return await self._parse(
            "rx_check", self.s.copilot_model, prompts.COPILOT_RX_CHECK, material, RxCheckDraft
        )

    async def draft_visit(self, material: str) -> tuple[VisitDraft, Usage]:
        return await self._parse(
            "visit_draft", self.s.copilot_model, prompts.COPILOT_VISIT_DRAFT, material, VisitDraft
        )

    async def draft_text(
        self, kind: Literal["handover", "reply"], material: str
    ) -> tuple[TextDraft, Usage]:
        system = prompts.COPILOT_HANDOVER if kind == "handover" else prompts.COPILOT_REPLY
        return await self._parse(kind, self.s.copilot_model, system, material, TextDraft)


@lru_cache
def _claude() -> ClaudeCopilot:
    return ClaudeCopilot()


def get_copilot() -> CopilotBrain:
    if not get_settings().anthropic_api_key:
        raise CopilotUnavailable("The copilot isn't set up yet (no Claude API key).")
    return _claude()
