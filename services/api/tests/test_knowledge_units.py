"""Parsing, chunking, redaction, fusion helpers: no database."""

from app.modules.knowledge.chunking import chunk_sections, count_tokens
from app.modules.knowledge.evaluation import doc_rank, summarise
from app.modules.knowledge.parsing import Section, content_type_for, parse_markdown
from app.modules.knowledge.retrieval import keyword_query

DOC = """# Visiting hours

Intro line.

## General wards
Visitors 4 pm to 7 pm.

### Children
Under 12 with an adult.

## ICU
One visitor at a time.
"""


def test_markdown_keeps_heading_paths_without_repeating_the_title() -> None:
    parsed = parse_markdown(DOC)
    assert parsed.title == "Visiting hours"
    assert [s.heading_path for s in parsed.sections] == [
        None,
        "General wards",
        "General wards > Children",
        "ICU",
    ]


def test_chunks_stay_within_a_section_and_overlap() -> None:
    para = " ".join(["word"] * 100)  # ~130 tokens
    sections = [
        Section(headings=["A"], text="\n\n".join([para] * 6)),
        Section(headings=["B"], text="short"),
    ]
    chunks = chunk_sections(sections, target=300, overlap=140)
    a = [c for c in chunks if c.heading_path == "A"]
    assert len(a) >= 3
    assert all(c.token_count <= 300 + 140 for c in a)
    # Each chunk after the first starts with the previous chunk's last paragraph.
    assert a[1].text.split("\n\n")[0] == a[0].text.split("\n\n")[-1]
    assert chunks[-1].heading_path == "B" and chunks[-1].text == "short"
    assert [c.ordinal for c in chunks] == list(range(len(chunks)))


def test_token_estimate() -> None:
    assert count_tokens("one two three four five six seven eight nine ten") == 13


def test_content_type_from_extension() -> None:
    assert content_type_for("leaflet.md", "application/octet-stream") == "text/markdown"
    assert content_type_for("x.PDF", None) == "application/pdf"


def test_keyword_query_ors_words_and_drops_symbols() -> None:
    assert keyword_query("Can I eat? (before test)") == "can | eat | before | test"
    assert keyword_query("?!") is None


def test_doc_rank_counts_documents_not_chunks() -> None:
    a, b, c = "a", "b", "c"
    assert doc_rank([a, a, b, c], c) == 3  # type: ignore[list-item, arg-type]
    assert doc_rank([a, b], c) is None  # type: ignore[list-item, arg-type]
    assert summarise([1, 2, None, 6], k=5) == {"hit_at_1": 0.25, "hit_at_k": 0.5, "mrr": 0.417}


def test_redaction_hides_identity_but_keeps_clinical_facts() -> None:
    from app.modules.knowledge.redaction import redact

    r = redact(
        "Patient Asha Rao, phone +91 98200 12345. HbA1c 8.1% on 3 Dec 2026. Metformin 500 mg.",
        allow=["Metformin", "HbA1c"],
    )
    assert "Asha" not in r.text and "98200" not in r.text
    assert "HbA1c 8.1%" in r.text and "3 Dec 2026" in r.text and "Metformin" in r.text
    assert r.count >= 2


def test_pdf_headings_come_from_font_size() -> None:
    from app.modules.knowledge.parsing import parse_pdf
    from tests.pdf import make_pdf

    parsed = parse_pdf(
        make_pdf(
            [
                (20, "Discharge advice"),
                (14, "Medicines"),
                (11, "Take metformin with food twice a day."),
                (14, "Follow-up"),
                (11, "Return in two weeks for a sugar check."),
            ]
        )
    )
    assert parsed.title == "Discharge advice"
    assert [(s.heading_path, s.page) for s in parsed.sections] == [
        ("Medicines", 1),
        ("Follow-up", 1),
    ]
    assert "metformin" in parsed.sections[0].text


async def test_voyage_calls_stop_at_the_free_allowance(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    import fakeredis
    import pytest

    from app.core import redis as redis_module
    from app.core.config import get_settings
    from app.modules.knowledge import embeddings

    monkeypatch.setattr(redis_module, "_client", fakeredis.FakeAsyncRedis(decode_responses=True))
    monkeypatch.setattr(get_settings(), "voyage_token_limit", 1000)
    await embeddings._record_usage("embed", {"usage": {"total_tokens": 999}})
    await embeddings._check_allowance("embed")  # still under
    await embeddings._record_usage("embed", {"usage": {"total_tokens": 1}})
    with pytest.raises(embeddings.FreeAllowanceUsed):
        await embeddings._check_allowance("embed")
    assert await embeddings.voyage_usage() == {"embed": 1000, "rerank": 0}
