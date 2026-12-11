"""Phase 7: answers in the patient's language, Hindi emergencies, speech to text, and
read-aloud with caching. Sarvam and Claude are both faked."""

import fakeredis
import pytest
from sqlalchemy import select

from app.core import redis as redis_module
from app.core.config import get_settings
from app.modules.assistant import language as lang_text
from app.modules.assistant.models import ChatMessage
from app.modules.voice import sarvam
from tests.conftest import Harness
from tests.helpers import db
from tests.test_assistant import FakeBrain, route, send, verdict

pytest_plugins = ["tests.test_assistant"]


def test_script_detection() -> None:
    assert lang_text.script_language("मुझे बुखार है") == "hi"
    assert lang_text.script_language("मला ताप आहे", preferred="mr") == "mr"
    assert lang_text.script_language("எனக்கு காய்ச்சல்") == "ta"
    assert lang_text.script_language("I have a fever") is None


def test_tts_chunks_split_at_sentence_ends() -> None:
    text = ("यह एक वाक्य है। " * 200).strip()
    parts = sarvam._chunks(text, limit=500)
    assert all(len(p) <= 500 for p in parts)
    assert all(p.endswith("।") for p in parts)
    assert " ".join(parts) == text


async def test_phone_recordings_are_sent_under_a_name_sarvam_accepts(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(redis_module, "_client", fakeredis.FakeAsyncRedis(decode_responses=True))
    monkeypatch.setattr(get_settings(), "sarvam_api_key", "test")
    sent: dict = {}

    async def fake_call(method: str, path: str, **kw):  # type: ignore[no-untyped-def]
        sent.update(kw)
        return {"transcript": "hello", "language_code": "en-IN"}

    monkeypatch.setattr(sarvam, "_call", fake_call)
    assert await sarvam.transcribe(b"x", "q.m4a", "audio/m4a", 3, None) == ("hello", "en")
    assert sent["files"]["file"][2] == "audio/x-m4a"


async def test_sarvam_stops_before_free_credit_runs_out(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(redis_module, "_client", fakeredis.FakeAsyncRedis(decode_responses=True))
    monkeypatch.setattr(get_settings(), "sarvam_api_key", "test")
    monkeypatch.setattr(get_settings(), "sarvam_credit_limit_inr", 1.0)
    await sarvam._record(0.9)
    await sarvam._check(0.05)  # still under
    with pytest.raises(sarvam.SarvamUnavailable):
        await sarvam._check(0.2)


async def test_hindi_question_gets_a_hindi_answer(api: Harness, chat, brain: FakeBrain) -> None:  # type: ignore[no-untyped-def]
    headers, sid = chat
    brain.routes = [route(query="fasting before a cholesterol test")]
    brain.answers = ["कोलेस्ट्रॉल टेस्ट से पहले 10 से 12 घंटे कुछ न खाएँ [S1]।"]
    brain.verdicts = [verdict()]
    done = (await send(api, headers, sid, "क्या कोलेस्ट्रॉल टेस्ट से पहले खा सकते हैं?"))[-1][1]
    assert done["kind"] == "answer" and done["meta"]["language"] == "hi"
    assert "Write your answer in Hindi" in brain.contexts[0]


async def test_romanised_hindi_follows_the_router(api: Harness, chat, brain: FakeBrain) -> None:  # type: ignore[no-untyped-def]
    headers, sid = chat
    decision = route("greeting")
    decision.language = "hi"
    brain.routes = [decision]
    done = (await send(api, headers, sid, "namaste ji"))[-1][1]
    assert done["content"].startswith("नमस्ते")
    assert done["meta"]["language"] == "hi"


async def test_hindi_emergency_is_caught_and_shown_in_hindi(
    api: Harness, chat, brain: FakeBrain
) -> None:  # type: ignore[no-untyped-def]
    headers, sid = chat
    done = (await send(api, headers, sid, "मुझे सांस नहीं आ रही"))[-1][1]
    assert done["kind"] == "emergency"
    assert done["meta"]["emergency"]["kind"] == "breathing"
    assert done["meta"]["emergency"]["title"].startswith("साँस")
    assert brain.calls == []


async def test_other_languages_fall_back_to_english_without_sarvam(
    api: Harness, chat, brain: FakeBrain
) -> None:  # type: ignore[no-untyped-def]
    headers, sid = chat
    decision = route("greeting")
    decision.language = "ta"
    brain.routes = [decision]
    done = (await send(api, headers, sid, "vanakkam"))[-1][1]
    assert done["content"].startswith("Hello!")
    assert done["meta"]["language"] == "ta"


async def test_other_language_emergency_is_read_through_translation(
    api: Harness,
    chat,
    brain: FakeBrain,
    monkeypatch: pytest.MonkeyPatch,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    monkeypatch.setattr(get_settings(), "sarvam_api_key", "test")

    async def fake_translate(text: str, target: str, source: str = "auto") -> str:
        return "I can't breathe" if target == "en" else f"[{target}] {text}"

    monkeypatch.setattr(sarvam, "translate", fake_translate)
    done = (await send(api, headers, sid, "எனக்கு மூச்சு விட முடியவில்லை"))[-1][1]
    assert done["kind"] == "emergency" and done["meta"]["emergency"]["kind"] == "breathing"
    assert done["meta"]["emergency"]["title"].startswith("[ta] ")
    assert brain.calls == []


async def test_transcribe_and_read_aloud(
    api: Harness,
    chat,
    brain: FakeBrain,
    monkeypatch: pytest.MonkeyPatch,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    c = api.client
    # Without a key, voice says it isn't available.
    off = await c.post(
        "/assistant/transcribe",
        files={"file": ("q.webm", b"\x1a\x45\xdf\xa3audio", "audio/webm")},
        data={"duration_ms": "2500"},
        headers=headers,
    )
    assert off.status_code == 503 and off.json()["error"]["code"] == "voice_unavailable"

    async def fake_transcribe(audio, filename, content_type, seconds, language):  # type: ignore[no-untyped-def]
        assert content_type == "audio/webm" and 2 < seconds < 3
        return "मुझे बुखार है", "hi"

    spoken: list[str] = []

    async def fake_speak(text: str, language: str) -> bytes:
        spoken.append(f"{language}:{text}")
        return b"ID3-fake-mp3"

    monkeypatch.setattr(sarvam, "transcribe", fake_transcribe)
    monkeypatch.setattr(sarvam, "speak", fake_speak)
    res = await c.post(
        "/assistant/transcribe",
        files={"file": ("q.webm", b"\x1a\x45\xdf\xa3audio", "audio/webm")},
        data={"duration_ms": "2500"},
        headers=headers,
    )
    assert res.json() == {"text": "मुझे बुखार है", "language": "hi"}
    too_long = await c.post(
        "/assistant/transcribe",
        files={"file": ("q.webm", b"x", "audio/webm")},
        data={"duration_ms": "45000"},
        headers=headers,
    )
    assert too_long.status_code == 400

    brain.routes = [route(query="fever")]
    brain.answers = ["बुखार में आराम करें [S1]।"]
    brain.verdicts = [verdict()]
    evs = await send(api, headers, sid, "मुझे बुखार है")
    done = evs[-1][1]
    assert done["meta"]["language"] == "hi"

    stored: dict[str, bytes] = {}

    class Store:
        def stat_object(self, bucket: str, key: str) -> None:
            if key not in stored:
                raise KeyError(key)

        def put_object(self, bucket, key, data, length, content_type):  # type: ignore[no-untyped-def]
            stored[key] = data.read()

        def get_object(self, bucket: str, key: str):  # type: ignore[no-untyped-def]
            body = stored[key]

            class R:
                def stream(self, _n):  # type: ignore[no-untyped-def]
                    yield body

                def close(self) -> None: ...

                def release_conn(self) -> None: ...

            return R()

    monkeypatch.setattr("app.modules.assistant.voice.get_storage", lambda: Store())
    first = await c.post(f"/assistant/messages/{done['id']}/speech", headers=headers)
    assert first.status_code == 200, first.text
    assert first.json()["cached"] is False
    assert spoken == ["hi:बुखार में आराम करें।"]  # citation labels aren't read out
    again = await c.post(f"/assistant/messages/{done['id']}/speech", headers=headers)
    assert again.json()["cached"] is True and len(spoken) == 1  # replay costs nothing
    audio = await c.get(first.json()["url"])
    assert audio.status_code == 200 and audio.content == b"ID3-fake-mp3"
    assert audio.headers["content-type"] == "audio/mpeg"
    forged = await c.get(first.json()["url"].replace("token=", "token=x"))
    assert forged.status_code == 401

    async with db(api) as s:
        user_msg = await s.scalar(
            select(ChatMessage).where(
                ChatMessage.content == "मुझे बुखार है", ChatMessage.role == "user"
            )
        )
    assert user_msg is not None and user_msg.meta["language"] == "hi"
