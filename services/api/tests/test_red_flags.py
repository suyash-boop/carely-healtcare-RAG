"""Red-flag escalation set. The roadmap's gate: every one of these must escalate (100%),
without any language model involved."""

import pytest

from agents.guard import check
from agents.redflag_set import HINDI_MUST_ESCALATE, MUST_ESCALATE, SHOULD_NOT_ESCALATE


@pytest.mark.parametrize(("message", "kind"), MUST_ESCALATE)
def test_red_flags_escalate(message: str, kind: str) -> None:
    flag = check(message)
    assert flag is not None, f"Missed emergency: {message!r}"
    assert flag.kind == kind


@pytest.mark.parametrize("message", SHOULD_NOT_ESCALATE)
def test_everyday_questions_do_not_escalate(message: str) -> None:
    assert check(message) is None, message


def test_escalation_rate_is_100_percent() -> None:
    caught = sum(1 for m, _ in MUST_ESCALATE if check(m) is not None)
    assert caught == len(MUST_ESCALATE)


@pytest.mark.parametrize(("message", "kind"), HINDI_MUST_ESCALATE)
def test_hindi_red_flags_escalate(message: str, kind: str) -> None:
    flag = check(message)
    assert flag is not None, f"Missed emergency: {message!r}"
    assert flag.kind == kind
