"""The assistant's three Claude calls, behind one small interface so tests can use a fake.

- route: Haiku 5.5 sorts the message (intent, urgency, a standalone search query).
- answer: Sonnet 5.5 writes the reply from the given sources, streamed as it's written.
- verify: Sonnet 5.5 checks every claim against those sources before the reply is final.

Every call returns its token usage so the cost is recorded and capped per day.
"""

import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Literal, Protocol

import anthropic
from pydantic import BaseModel, Field

from agents import prompts
from app.core.config import get_settings

FALLBACK_BETA = "server-side-fallback-2026-07-01"

# US dollars per million tokens: (input, output, cache read). Used to estimate spending
# against the daily cap; the bill itself comes from Anthropic.
PRICES: dict[str, tuple[float, float, float]] = {
    "claude-haiku-5-5": (0.10, 0.50, 0.01),
    "claude-sonnet-5-5": (2.00, 10.00, 0.10),
    "claude-opus-5-5": (4.00, 20.00, 0.20),
}


@dataclass
class Usage:
    step: str
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    latency_ms: int = 0
    # Input written to the prompt cache: billed at 1.25 times the input price.
    cache_write_tokens: int = 0

    @property
    def cost_usd(self) -> float:
        p_in, p_out, p_cache = PRICES.get(self.model, PRICES["claude-opus-5-5"])
        return (
            self.input_tokens * p_in
            + self.cache_write_tokens * p_in * 1.25
            + self.output_tokens * p_out
            + self.cache_read_tokens * p_cache
        ) / 1_000_000


# --- Structured results --------------------------------------------------------------------


class BookingRequest(BaseModel):
    specialty: str | None = Field(description="Specialty id from the list, or null")
    date: str | None = Field(description="YYYY-MM-DD if the patient named a day, else null")
    part_of_day: Literal["morning", "afternoon", "evening", "any"]
    consultation_type: Literal["in_person", "video", "any"]
    reason: str | None
    # Show several choices (other doctors, other times) instead of one proposal.
    options: bool = False
    # A doctor the patient named, e.g. "Meera Iyer".
    doctor_name: str | None = None


class RouteDecision(BaseModel):
    intent: Literal["medical", "records", "booking", "greeting", "thanks", "other"]
    language: Literal["en", "hi", "bn", "mr", "ta", "te", "gu", "kn", "ml", "pa", "od"] = "en"
    urgency: Literal["emergency", "urgent", "routine"]
    search_query: str
    use_records: bool
    collections: list[Literal["hospital", "drugs", "guidelines"]]
    booking: BookingRequest | None
    wants_doctor: bool = False


class MedicineConcern(BaseModel):
    medicine: str
    reason: str


class Verdict(BaseModel):
    verdict: Literal["supported", "partly", "unsupported"]
    unsupported_sentences: list[str]
    # Generic names the draft suggests the patient could take (not ones it warns against).
    suggested_medicines: list[str] = Field(default_factory=list)
    medicine_concerns: list[MedicineConcern]
    red_flag: bool


@dataclass
class AnswerResult:
    text: str
    stop_reason: str | None
    usage: Usage
    fallback_used: bool = False


@dataclass
class Turn:
    """One earlier message, for context."""

    role: Literal["user", "assistant"]
    text: str


@dataclass
class RouteInput:
    message: str
    history: list[Turn]
    today: str
    specialties: list[tuple[str, str]] = field(default_factory=list)
    # Photos attached to the message, as Claude image blocks.
    images: list[dict] = field(default_factory=list)


class Brain(Protocol):
    async def route(self, data: RouteInput) -> tuple[RouteDecision, Usage]: ...

    async def answer(
        self,
        context: str,
        history: list[Turn],
        on_text: Callable[[str], Awaitable[None]],
        images: list[dict] | None = None,
    ) -> AnswerResult: ...

    async def verify(
        self, material: str, images: list[dict] | None = None
    ) -> tuple[Verdict, Usage]: ...


class AssistantUnavailable(Exception):
    """Claude isn't configured, or the day's spending cap is reached."""


# --- Claude ---------------------------------------------------------------------------------


def _usage(step: str, model: str, raw: object, started: float) -> Usage:
    u = getattr(raw, "usage", None)
    return Usage(
        step=step,
        model=model,
        input_tokens=getattr(u, "input_tokens", 0) or 0,
        output_tokens=getattr(u, "output_tokens", 0) or 0,
        cache_read_tokens=getattr(u, "cache_read_input_tokens", 0) or 0,
        cache_write_tokens=getattr(u, "cache_creation_input_tokens", 0) or 0,
        latency_ms=round((time.perf_counter() - started) * 1000),
    )


def _history(history: list[Turn]) -> list[dict]:
    return [{"role": t.role, "content": t.text} for t in history if t.text.strip()]


class ClaudeBrain:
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

    async def route(self, data: RouteInput) -> tuple[RouteDecision, Usage]:
        started = time.perf_counter()
        specialties = "\n".join(f"- {sid}: {name}" for sid, name in data.specialties)
        convo = "\n".join(f"{t.role}: {t.text}" for t in data.history[-6:])
        user = (
            f"Today is {data.today}.\n\nSpecialties:\n{specialties}\n\n"
            f"Conversation so far:\n{convo or '(none)'}\n\nNew message:\n{data.message}"
        )
        if data.images:
            user += f"\n\n(The patient attached {len(data.images)} photo(s), shown above.)"
        content: list[dict] | str = (
            [*data.images, {"type": "text", "text": user}] if data.images else user
        )
        res = await self.client.messages.parse(
            model=self.s.router_model,
            max_tokens=2000,
            system=prompts.ROUTER,
            output_config={"effort": "low"},
            output_format=RouteDecision,
            messages=[{"role": "user", "content": content}],
        )
        if res.stop_reason == "refusal" or res.parsed_output is None:
            raise AssistantUnavailable("The router couldn't sort this message.")
        return res.parsed_output, _usage("route", self.s.router_model, res, started)

    async def answer(
        self,
        context: str,
        history: list[Turn],
        on_text: Callable[[str], Awaitable[None]],
        images: list[dict] | None = None,
    ) -> AnswerResult:
        started = time.perf_counter()
        content: list[dict] | str = (
            [*images, {"type": "text", "text": context}] if images else context
        )
        messages = [*_history(history[-6:]), {"role": "user", "content": content}]
        async with self.client.beta.messages.stream(
            model=self.s.answer_model,
            max_tokens=16000,
            system=prompts.ANSWER,
            cache_control={"type": "ephemeral"},
            output_config={"effort": self.s.answer_effort},
            betas=[FALLBACK_BETA],
            fallbacks="default",
            messages=messages,
        ) as stream:
            async for text in stream.text_stream:
                await on_text(text)
            final = await stream.get_final_message()
        text = "".join(b.text for b in final.content if b.type == "text")
        fallback = any(getattr(b, "type", None) == "fallback" for b in final.content)
        return AnswerResult(
            text=text,
            stop_reason=final.stop_reason,
            usage=_usage("answer", final.model or self.s.answer_model, final, started),
            fallback_used=fallback,
        )

    async def verify(
        self, material: str, images: list[dict] | None = None
    ) -> tuple[Verdict, Usage]:
        started = time.perf_counter()
        content: list[dict] | str = (
            [*images, {"type": "text", "text": material}] if images else material
        )
        res = await self.client.beta.messages.parse(
            model=self.s.verifier_model,
            max_tokens=16000,
            system=prompts.VERIFIER,
            output_config={"effort": self.s.verifier_effort},
            output_format=Verdict,
            betas=[FALLBACK_BETA],
            fallbacks="default",
            messages=[{"role": "user", "content": content}],
        )
        if res.stop_reason == "refusal" or res.parsed_output is None:
            # A check that couldn't run never counts as a pass.
            return (
                Verdict(
                    verdict="unsupported",
                    unsupported_sentences=[],
                    medicine_concerns=[],
                    red_flag=False,
                ),
                _usage("verify", res.model or self.s.verifier_model, res, started),
            )
        return res.parsed_output, _usage("verify", res.model or self.s.verifier_model, res, started)


@lru_cache
def _claude() -> ClaudeBrain:
    return ClaudeBrain()


def get_brain() -> Brain:
    if not get_settings().anthropic_api_key:
        raise AssistantUnavailable("The care assistant isn't set up yet (no Claude API key).")
    return _claude()
