"""Section-aware chunking: chunks never cross a heading, aim for ~450 tokens, and repeat a
little of the previous chunk so an answer split across a boundary is still found."""

import re
from dataclasses import dataclass

from app.modules.knowledge.parsing import Section


@dataclass
class ChunkDraft:
    ordinal: int
    heading_path: str | None
    page: int | None
    text: str
    token_count: int


def count_tokens(text: str) -> int:
    """Close enough for sizing chunks: about 1.3 tokens per English word."""
    return max(1, round(len(text.split()) * 1.3))


def _paragraphs(text: str) -> list[str]:
    parts = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    out: list[str] = []
    for p in parts:
        # A single huge paragraph is split by sentences.
        if count_tokens(p) > 300:
            sentences = re.split(r"(?<=[.!?])\s+", p)
            out.extend(s for s in sentences if s.strip())
        else:
            out.append(p)
    return out


def chunk_sections(
    sections: list[Section], target: int = 450, overlap: int = 60
) -> list[ChunkDraft]:
    chunks: list[ChunkDraft] = []
    for section in sections:
        paras = _paragraphs(section.text)
        current: list[str] = []
        size = 0
        for para in paras:
            t = count_tokens(para)
            if current and size + t > target:
                chunks.append(_make(len(chunks), section, current))
                # Carry the tail of the last chunk forward as overlap.
                tail: list[str] = []
                tail_size = 0
                for prev in reversed(current):
                    pt = count_tokens(prev)
                    if tail_size + pt > overlap:
                        break
                    tail.insert(0, prev)
                    tail_size += pt
                current, size = tail, tail_size
            current.append(para)
            size += t
        if current:
            chunks.append(_make(len(chunks), section, current))
    return chunks


def _make(ordinal: int, section: Section, paras: list[str]) -> ChunkDraft:
    text = "\n\n".join(paras)
    return ChunkDraft(
        ordinal=ordinal,
        heading_path=section.heading_path,
        page=section.page,
        text=text,
        token_count=count_tokens(text),
    )


def text_for_embedding(title: str, chunk: ChunkDraft) -> str:
    """What gets embedded: the document title and heading path give the chunk its context."""
    where = " > ".join(x for x in (title, chunk.heading_path) if x)
    return f"{where}\n\n{chunk.text}" if where else chunk.text
