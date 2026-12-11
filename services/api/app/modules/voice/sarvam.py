"""Sarvam AI: speech-to-text (saaras), text-to-speech (bulbul) and translation (mayura)
for Indian languages, called from the API so the key never reaches the app.

Every call is counted against a credit limit (Rs 90 by default, inside the Rs 100 a new
account gets), estimated from Sarvam's published pay-as-you-go prices. At the limit the
app stops calling Sarvam rather than running into paid use.
"""

import asyncio
import base64
import logging
import re

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

URL = "https://api.sarvam.ai"
USAGE_KEY = "usage:sarvam:inr"

# The app's language codes -> Sarvam's BCP-47 codes.
LANGUAGES: dict[str, str] = {
    "en": "en-IN",
    "hi": "hi-IN",
    "bn": "bn-IN",
    "mr": "mr-IN",
    "ta": "ta-IN",
    "te": "te-IN",
    "gu": "gu-IN",
    "kn": "kn-IN",
    "ml": "ml-IN",
    "pa": "pa-IN",
    "od": "od-IN",
}
FROM_SARVAM = {v: k for k, v in LANGUAGES.items()}

# Rupees, pay-as-you-go, before GST.
STT_PER_MINUTE = 0.49
TTS_PER_1000_CHARS = {"bulbul:v3": 3.0, "bulbul:v4-flash": 2.0}
TRANSLATE_PER_1000_CHARS = 2.0
TTS_MAX_CHARS = 2000  # the API allows 2,500; stay under it
# Names Sarvam accepts for the same formats (it rejects "audio/m4a", which phones send).
SARVAM_AUDIO_TYPE = {"audio/m4a": "audio/x-m4a", "video/webm": "audio/webm"}
# Read-aloud is split into pieces about this long and made in parallel.
SPEAK_CHUNK_CHARS = 160


class SarvamError(Exception):
    pass


class SarvamUnavailable(SarvamError):
    """No key, or the free-credit limit is reached."""


def configured() -> bool:
    return bool(get_settings().sarvam_api_key)


async def used_inr() -> float:
    from app.core.redis import get_redis

    return float(await get_redis().get(USAGE_KEY) or 0.0)


async def _check(cost: float) -> None:
    s = get_settings()
    if not s.sarvam_api_key:
        raise SarvamUnavailable("Voice isn't set up yet.")
    if await used_inr() + cost > s.sarvam_credit_limit_inr:
        raise SarvamUnavailable("Voice has reached its free-credit limit.")


async def _record(cost: float) -> None:
    from app.core.redis import get_redis

    await get_redis().incrbyfloat(USAGE_KEY, round(cost, 4))


async def _call(method: str, path: str, **kwargs) -> dict:  # type: ignore[no-untyped-def]
    headers = {"api-subscription-key": get_settings().sarvam_api_key}
    delay = 1.0
    async with httpx.AsyncClient(timeout=60) as client:
        for attempt in range(4):
            try:
                res = await client.request(method, f"{URL}{path}", headers=headers, **kwargs)
            except httpx.TransportError as exc:
                if attempt == 3:
                    raise SarvamError(f"Couldn't reach Sarvam: {exc}") from exc
            else:
                if res.status_code == 200:
                    return res.json()
                if res.status_code == 402:
                    raise SarvamUnavailable("The Sarvam account has no credit left.")
                if res.status_code not in (429, 500, 502, 503, 504) or attempt == 3:
                    raise SarvamError(f"Sarvam error {res.status_code}: {res.text[:200]}")
            await asyncio.sleep(delay)
            delay *= 2
    raise SarvamError("Sarvam didn't respond.")


async def transcribe(
    audio: bytes, filename: str, content_type: str, seconds: float, language: str | None
) -> tuple[str, str | None]:
    """Speech in any of the supported languages -> (text, app language code)."""
    s = get_settings()
    seconds = max(1.0, min(seconds, float(s.voice_max_seconds)))
    cost = seconds / 60 * STT_PER_MINUTE
    await _check(cost)
    data = await _call(
        "POST",
        "/speech-to-text",
        files={"file": (filename, audio, SARVAM_AUDIO_TYPE.get(content_type, content_type))},
        data={
            "model": s.sarvam_stt_model,
            "mode": "transcribe",
            "language_code": LANGUAGES.get(language or "", "unknown"),
        },
    )
    await _record(cost)
    return (data.get("transcript") or "").strip(), FROM_SARVAM.get(data.get("language_code") or "")


def _chunks(text: str, limit: int = TTS_MAX_CHARS) -> list[str]:
    """Split at sentence ends (including the Devanagari danda) to stay under the limit."""
    sentences = re.split(r"(?<=[.!?।])\s+", text.strip())
    out: list[str] = []
    current = ""
    for sentence in sentences:
        while len(sentence) > limit:
            out.append(sentence[:limit])
            sentence = sentence[limit:]
        if current and len(current) + 1 + len(sentence) > limit:
            out.append(current)
            current = sentence
        else:
            current = f"{current} {sentence}".strip()
    if current:
        out.append(current)
    return out


async def speak(text: str, language: str) -> bytes:
    """Text -> MP3 audio, read in the given language."""
    s = get_settings()
    parts = _chunks(text, limit=SPEAK_CHUNK_CHARS)
    per_k = TTS_PER_1000_CHARS.get(s.sarvam_tts_model, 3.0)
    cost = sum(len(p) for p in parts) / 1000 * per_k
    await _check(cost)
    gate = asyncio.Semaphore(4)

    async def one(part: str) -> bytes:
        async with gate:
            data = await _call(
                "POST",
                "/text-to-speech",
                json={
                    "text": part,
                    "language_code": LANGUAGES.get(language, "en-IN"),
                    "model": s.sarvam_tts_model,
                    "speaker": s.sarvam_tts_speaker,
                    "pace": 0.95,
                    "speech_sample_rate": 24000,
                    "output_audio_codec": "mp3",
                    "enable_preprocessing": True,
                },
            )
        return b"".join(base64.b64decode(a) for a in data.get("audios") or [])

    # Short pieces made side by side are much faster than one long request; MP3 frames
    # can be joined end to end in order.
    audio = b"".join(await asyncio.gather(*(one(p) for p in parts)))
    await _record(cost)
    return audio


async def translate(text: str, target: str, source: str = "auto") -> str:
    s = get_settings()
    text = text.strip()[:1000]
    cost = len(text) / 1000 * TRANSLATE_PER_1000_CHARS
    await _check(cost)
    data = await _call(
        "POST",
        "/translate",
        json={
            "input": text,
            "source_language_code": "auto" if source == "auto" else LANGUAGES.get(source, "auto"),
            "target_language_code": LANGUAGES[target],
            "model": s.sarvam_translate_model,
            "mode": "formal",
        },
    )
    await _record(cost)
    return (data.get("translated_text") or "").strip()
