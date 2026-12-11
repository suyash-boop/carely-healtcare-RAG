"""Embeddings and reranking.

Voyage AI (voyage-4, rerank-3) when VOYAGE_API_KEY is set. Without a key, a local hashing
embedder stands in so development and tests run offline. It matches on shared words only,
so its search quality is not meaningful, and chunks remember which model embedded them:
search only compares vectors from the same model.
"""

import asyncio
import hashlib
import itertools
import logging
import math
import re
from dataclasses import dataclass
from typing import Protocol

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

VOYAGE_URL = "https://api.voyageai.com/v1"
BATCH = 64  # texts per embeddings request
LOCAL_MODEL = "local-hash-1"


class EmbeddingError(Exception):
    pass


class FreeAllowanceUsed(EmbeddingError):
    """The app stopped calling Voyage before its free tokens run out."""


USAGE_KEY = "usage:voyage:{kind}_tokens"


async def _check_allowance(kind: str) -> None:
    from app.core.redis import get_redis

    used = int(await get_redis().get(USAGE_KEY.format(kind=kind)) or 0)
    if used >= get_settings().voyage_token_limit:
        raise FreeAllowanceUsed(
            f"Voyage {kind} usage reached the safety limit ({used:,} tokens), so the app "
            "stopped calling it to stay inside the free allowance."
        )


async def _record_usage(kind: str, data: dict) -> None:
    from app.core.redis import get_redis

    tokens = int((data.get("usage") or {}).get("total_tokens") or 0)
    if tokens:
        await get_redis().incrby(USAGE_KEY.format(kind=kind), tokens)


async def voyage_usage() -> dict[str, int]:
    from app.core.redis import get_redis

    r = get_redis()
    return {
        kind: int(await r.get(USAGE_KEY.format(kind=kind)) or 0) for kind in ("embed", "rerank")
    }


class Embedder(Protocol):
    model: str

    async def embed(self, texts: list[str], kind: str) -> list[list[float]]: ...


@dataclass
class Reranked:
    index: int
    score: float


async def _post(client: httpx.AsyncClient, path: str, body: dict) -> dict:
    """POST with retries. Rate limits (429) wait out the limit: accounts without a payment
    method are held to 3 requests a minute, so a wait of about 20 seconds is normal there."""
    delay = 1.0
    for attempt in range(8):
        try:
            res = await client.post(f"{VOYAGE_URL}{path}", json=body)
        except httpx.TransportError as exc:
            if attempt == 7:
                raise EmbeddingError(f"Couldn't reach Voyage AI: {exc}") from exc
            await asyncio.sleep(delay)
            delay = min(delay * 2, 30)
            continue
        if res.status_code == 200:
            return res.json()
        if res.status_code == 429 and attempt < 7:
            retry_after = res.headers.get("retry-after")
            wait = float(retry_after) if retry_after and retry_after.isdigit() else 21.0
            logger.info("Voyage rate limit; waiting %.0f s", wait)
            await asyncio.sleep(wait)
            continue
        if res.status_code in (500, 502, 503, 504) and attempt < 7:
            await asyncio.sleep(delay)
            delay = min(delay * 2, 30)
            continue
        raise EmbeddingError(f"Voyage AI error {res.status_code}: {res.text[:200]}")
    raise EmbeddingError("Voyage AI didn't respond.")


class VoyageEmbedder:
    def __init__(self, api_key: str, model: str, dimensions: int) -> None:
        self.model = model
        self.dimensions = dimensions
        self._headers = {"Authorization": f"Bearer {api_key}"}

    async def embed(self, texts: list[str], kind: str) -> list[list[float]]:
        """`kind` is "document" for chunks, "query" for searches."""
        out: list[list[float]] = []
        async with httpx.AsyncClient(headers=self._headers, timeout=60) as client:
            for i in range(0, len(texts), BATCH):
                await _check_allowance("embed")
                data = await _post(
                    client,
                    "/embeddings",
                    {
                        "input": texts[i : i + BATCH],
                        "model": self.model,
                        "input_type": kind,
                        "output_dimension": self.dimensions,
                    },
                )
                await _record_usage("embed", data)
                rows = sorted(data["data"], key=lambda d: d["index"])
                out.extend(r["embedding"] for r in rows)
        return out


_WORD = re.compile(r"[a-z0-9]+")


class LocalHashEmbedder:
    """Offline stand-in: hashed word and word-pair features, normalised. Not a real model."""

    model = LOCAL_MODEL

    def __init__(self, dimensions: int) -> None:
        self.dimensions = dimensions

    def _one(self, text: str) -> list[float]:
        vec = [0.0] * self.dimensions
        words = _WORD.findall(text.lower())
        features = words + [f"{a} {b}" for a, b in itertools.pairwise(words)]
        for f in features:
            h = int.from_bytes(hashlib.blake2b(f.encode(), digest_size=8).digest(), "big")
            vec[h % self.dimensions] += 1.0 if (h >> 63) & 1 else -1.0
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [v / norm for v in vec]

    async def embed(self, texts: list[str], kind: str) -> list[list[float]]:
        return [self._one(t) for t in texts]


def get_embedder() -> Embedder:
    s = get_settings()
    if s.voyage_api_key:
        return VoyageEmbedder(s.voyage_api_key, s.embedding_model, s.embedding_dimensions)
    return LocalHashEmbedder(s.embedding_dimensions)


async def rerank(query: str, documents: list[str], top_k: int) -> list[Reranked] | None:
    """Voyage rerank-3. Returns None without an API key, or if the reranker is unavailable,
    so search falls back to the fused order rather than failing."""
    s = get_settings()
    if not s.voyage_api_key or not documents:
        return None
    try:
        await _check_allowance("rerank")
        async with httpx.AsyncClient(
            headers={"Authorization": f"Bearer {s.voyage_api_key}"}, timeout=30
        ) as client:
            data = await _post(
                client,
                "/rerank",
                {
                    "query": query,
                    "documents": documents,
                    "model": s.rerank_model,
                    "top_k": min(top_k, len(documents)),
                },
            )
    except EmbeddingError as exc:
        logger.warning("Rerank skipped: %s", exc)
        return None
    await _record_usage("rerank", data)
    return [Reranked(index=d["index"], score=d["relevance_score"]) for d in data["data"]]
