"""Knowledge base: upload and ingestion, search with sources, privacy of patient documents,
and evaluation runs. Uses the offline embedder (no Voyage calls) and in-memory storage."""

import io
import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from app.modules.identity.models import User
from app.modules.knowledge import evaluation, ingestion
from app.modules.knowledge.models import EvalSet, KnowledgeCollection, SourceDocument
from app.modules.patients.models import Patient
from app.modules.scheduling.models import Appointment
from tests.conftest import Harness, sign_in
from tests.helpers import approved_doctor, db, onboarded_patient
from tests.pdf import make_pdf

LEAFLET = b"""# Visiting hours

## General wards
Visitors are welcome every day from 4 pm to 7 pm. Two visitors at the bedside at a time.

## Intensive care
One visitor at a time for fifteen minutes, from 11 am to noon.
"""

FASTING = b"""# Blood tests

## Fasting
Fast for 10 to 12 hours before a lipid profile or a fasting sugar test. Plain water is fine.
"""


VISITING = "hospital/visiting-hours"


class FakeStorage:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}

    def put_object(
        self, bucket: str, key: str, data: io.BytesIO, length: int, content_type: str
    ) -> None:
        self.objects[key] = data.read()

    def get_object(self, bucket: str, key: str) -> SimpleNamespace:
        body = self.objects[key]
        return SimpleNamespace(
            read=lambda: body,
            stream=lambda _n: iter([body]),
            close=lambda: None,
            release_conn=lambda: None,
        )

    def remove_object(self, bucket: str, key: str) -> None:
        self.objects.pop(key, None)


@pytest.fixture
def storage(monkeypatch: pytest.MonkeyPatch) -> FakeStorage:
    fake = FakeStorage()
    for target in (
        "app.modules.knowledge.service.get_storage",
        "app.modules.knowledge.ingestion.get_storage",
        "app.modules.documents.service.get_storage",
    ):
        monkeypatch.setattr(target, lambda: fake)
    return fake


@pytest.fixture
def queued(monkeypatch: pytest.MonkeyPatch) -> list[uuid.UUID]:
    """Captures ingestion requests instead of sending them to the worker."""
    ids: list[uuid.UUID] = []
    monkeypatch.setattr("app.modules.knowledge.service.enqueue_ingest", ids.append)
    monkeypatch.setattr("app.modules.knowledge.service.enqueue_eval", lambda _id: None)
    return ids


async def _admin(h: Harness, email: str = "kb.admin@example.com") -> dict[str, str]:
    async with db(h) as s:
        s.add(User(email=email, role="admin", is_active=True))
        await s.commit()
    return await sign_in(h, email)


async def _ingest_all(h: Harness, ids: list[uuid.UUID]) -> None:
    async with db(h) as s:
        for i in ids:
            await ingestion.ingest(s, i)
    ids.clear()


async def _upload(h: Harness, admin: dict, slug: str, name: str, body: bytes) -> dict:
    res = await h.client.post(
        f"/admin/knowledge/collections/{slug}/documents",
        files={"file": (name, body, "application/octet-stream")},
        headers=admin,
    )
    assert res.status_code == 201, res.text
    return res.json()


async def test_upload_ingest_and_search_with_sources(
    api: Harness, storage: FakeStorage, queued: list[uuid.UUID]
) -> None:
    c = api.client
    admin = await _admin(api)
    doc = await _upload(api, admin, "hospital", "visiting-hours.md", LEAFLET)
    assert doc["status"] == "queued" and doc["title"] == "Visiting hours"
    await _upload(api, admin, "hospital", "blood-tests.md", FASTING)

    dup = await c.post(
        "/admin/knowledge/collections/hospital/documents",
        files={"file": ("again.md", LEAFLET, "text/markdown")},
        headers=admin,
    )
    assert dup.status_code == 409

    await _ingest_all(api, queued)
    ready = (await c.get(f"/admin/knowledge/documents/{doc['id']}", headers=admin)).json()
    assert ready["status"] == "ready" and ready["chunk_count"] == 2
    assert [s["step"] for s in ready["job"]["steps"]] == ["parsed", "chunked", "embedded", "stored"]

    patient = await onboarded_patient(api, "kb.patient@example.com")
    res = await c.post(
        "/knowledge/search",
        json={"query": "visitors general wards evening", "k": 3},
        headers=patient,
    )
    assert res.status_code == 200, res.text
    out = res.json()
    assert out["reranked"] is False  # no Voyage key in tests
    top = out["hits"][0]
    assert top["document_title"] == "Visiting hours"
    assert top["heading_path"] == "General wards"
    assert top["collection"] == "hospital"
    assert top["keyword_rank"] == 1
    assert "patient_docs" in out["searched"]

    overview = (await c.get("/admin/knowledge", headers=admin)).json()
    hospital = next(x for x in overview["collections"] if x["slug"] == "hospital")
    assert hospital["documents"] == 2 and hospital["by_status"] == {"ready": 2}
    assert overview["voyage_configured"] is False

    # Re-ingest and delete.
    again = await c.post(f"/admin/knowledge/documents/{doc['id']}/reingest", headers=admin)
    assert again.json()["status"] == "queued"
    await _ingest_all(api, queued)
    gone = await c.delete(f"/admin/knowledge/documents/{doc['id']}", headers=admin)
    assert gone.status_code == 204
    hits = (
        await c.post("/knowledge/search", json={"query": "visitors wards"}, headers=patient)
    ).json()["hits"]
    assert all(h["document_title"] != "Visiting hours" for h in hits)


async def test_unsupported_files_are_refused_or_flagged(
    api: Harness, storage: FakeStorage, queued: list[uuid.UUID]
) -> None:
    admin = await _admin(api)
    bad = await api.client.post(
        "/admin/knowledge/collections/hospital/documents",
        files={"file": ("photo.jpg", b"\xff\xd8", "image/jpeg")},
        headers=admin,
    )
    assert bad.status_code == 400
    doc = await _upload(api, admin, "drugs", "broken.pdf", b"%PDF-1.4 not really a pdf")
    await _ingest_all(api, queued)
    after = (await api.client.get(f"/admin/knowledge/documents/{doc['id']}", headers=admin)).json()
    assert after["status"] in ("failed", "unsupported")
    assert after["error"]


async def test_patient_reports_are_private_to_patient_and_their_doctors(
    api: Harness, storage: FakeStorage, queued: list[uuid.UUID]
) -> None:
    c = api.client
    owner = await onboarded_patient(api, "kb.owner@example.com")
    other = await onboarded_patient(api, "kb.other@example.com")
    report = make_pdf(
        [
            (20, "Lab report"),
            (14, "Result"),
            (11, "Patient Asha Rao. HbA1c 8.1 percent, above the target range."),
            (11, "Phone +91 98200 12345. Sample taken in the morning."),
        ]
    )
    up = await c.post(
        "/documents",
        files={"file": ("hba1c-report.pdf", report, "application/pdf")},
        data={"kind": "report"},
        headers=owner,
    )
    assert up.status_code == 201, up.text
    assert len(queued) == 1
    await _ingest_all(api, queued)

    async with db(api) as s:
        doc = await s.scalar(select(SourceDocument).where(SourceDocument.patient_id.is_not(None)))
        assert doc is not None and doc.status == "ready", doc and doc.error
        chunk_text = (await s.execute(select(SourceDocument.title))).scalars().all()
        assert "Lab report" in chunk_text  # its own heading, not the file name
        from app.modules.knowledge.models import Chunk

        [stored] = (await s.scalars(select(Chunk.text).where(Chunk.document_id == doc.id))).all()
    assert "Asha" not in stored and "98200" not in stored  # redacted before storing
    assert "HbA1c 8.1" in stored

    query = {"query": "HbA1c result above target", "collections": ["patient_docs"]}
    mine = (await c.post("/knowledge/search", json=query, headers=owner)).json()["hits"]
    assert [h["collection"] for h in mine] == ["patient_docs"]
    theirs = (await c.post("/knowledge/search", json=query, headers=other)).json()["hits"]
    assert theirs == []

    # A doctor sees it only once the patient has booked with them.
    doctor_id = await approved_doctor(api, "kb.doc@example.com")
    doctor = await sign_in(api, "kb.doc@example.com")
    assert (await c.post("/knowledge/search", json=query, headers=doctor)).json()["hits"] == []
    async with db(api) as s:
        user = await s.scalar(select(User).where(User.email == "kb.owner@example.com"))
        patient = await s.scalar(select(Patient).where(Patient.user_id == user.id))  # type: ignore[union-attr]
        start = datetime.now(UTC) + timedelta(days=1)
        s.add(
            Appointment(
                patient_id=patient.id,  # type: ignore[union-attr]
                practitioner_id=doctor_id,
                starts_at=start,
                ends_at=start + timedelta(minutes=30),
                status="booked",
                consultation_type="in_person",
            )
        )
        await s.commit()
    seen = (await c.post("/knowledge/search", json=query, headers=doctor)).json()["hits"]
    assert len(seen) == 1

    # Admins see counts for patient documents, never their contents.
    admin = await _admin(api)
    listing = await c.get("/admin/knowledge/collections/patient_docs/documents", headers=admin)
    assert listing.status_code == 403
    admin_hits = (await c.post("/knowledge/search", json=query, headers=admin)).json()
    assert admin_hits["hits"] == [] and "patient_docs" not in admin_hits["searched"]


async def test_photo_reports_are_marked_unsupported(
    api: Harness, storage: FakeStorage, queued: list[uuid.UUID]
) -> None:
    owner = await onboarded_patient(api, "kb.photo@example.com")
    up = await api.client.post(
        "/documents",
        files={"file": ("scan.jpg", b"\xff\xd8\xff", "image/jpeg")},
        data={"kind": "report"},
        headers=owner,
    )
    assert up.status_code == 201
    assert queued == []
    async with db(api) as s:
        doc = await s.scalar(select(SourceDocument).where(SourceDocument.filename == "scan.jpg"))
    assert doc is not None and doc.status == "unsupported"


async def test_evaluation_scores_each_retrieval_stage(
    api: Harness, storage: FakeStorage, queued: list[uuid.UUID]
) -> None:
    c = api.client
    admin = await _admin(api)
    await _upload(api, admin, "hospital", "visiting-hours.md", LEAFLET)
    await _upload(api, admin, "hospital", "blood-tests.md", FASTING)
    await _ingest_all(api, queued)
    async with db(api) as s:
        docs = (await s.scalars(select(SourceDocument))).all()
        for d in docs:
            d.source_key = f"hospital/{d.filename.removesuffix('.md')}"
        hospital = await s.scalar(
            select(KnowledgeCollection).where(KnowledgeCollection.slug == "hospital")
        )
        s.add(
            EvalSet(
                name="Test set",
                collection_id=hospital.id,  # type: ignore[union-attr]
                questions=[
                    {
                        "question": "visitors in general wards",
                        "expected": "hospital/visiting-hours",
                    },
                    {
                        "question": "fasting before lipid profile",
                        "expected": "hospital/blood-tests",
                    },
                ],
            )
        )
        await s.commit()

    [eval_set] = (await c.get("/admin/knowledge/evaluations", headers=admin)).json()
    started = await c.post(f"/admin/knowledge/evaluations/{eval_set['id']}/runs", headers=admin)
    assert started.status_code == 202
    run_id = started.json()["id"]
    async with db(api) as s:
        await evaluation.run(s, uuid.UUID(run_id))
    run = (await c.get(f"/admin/knowledge/runs/{run_id}", headers=admin)).json()
    assert run["status"] == "done", run["error"]
    assert set(run["metrics"]) >= {"vector", "keyword", "hybrid", "reranked"}
    assert run["metrics"]["keyword"]["hit_at_1"] == 1.0
    assert run["metrics"]["hybrid"]["hit_at_k"] == 1.0
    assert run["rerank_model"] is None  # no reranker without a key
    assert [r["ranks"]["hybrid"] for r in run["results"]] == [1, 1]
