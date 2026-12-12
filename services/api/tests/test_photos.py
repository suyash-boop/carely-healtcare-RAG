"""Photos in the care assistant: upload, send with a question, seen by every model step,
cited as [P1], shown back through short-lived links, and private to their owner."""

import pytest
from sqlalchemy import select

from app.modules.assistant.models import AnswerSource, ChatAttachment
from tests.conftest import Harness
from tests.helpers import db, onboarded_patient
from tests.test_assistant import FakeBrain, route, send, verdict
from tests.test_knowledge import FakeStorage

pytest_plugins = ["tests.test_assistant"]

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


@pytest.fixture
def store(monkeypatch: pytest.MonkeyPatch) -> FakeStorage:
    fake = FakeStorage()
    monkeypatch.setattr("app.modules.assistant.photos.get_storage", lambda: fake)
    return fake


async def _upload(api: Harness, headers: dict, body: bytes = PNG, kind: str = "image/png"):  # type: ignore[no-untyped-def]
    return await api.client.post(
        "/assistant/attachments", files={"file": ("strip.png", body, kind)}, headers=headers
    )


async def test_a_photo_is_read_cited_and_shown_back(
    api: Harness,
    chat,
    brain: FakeBrain,
    store: FakeStorage,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    up = await _upload(api, headers)
    assert up.status_code == 200, up.text
    att = up.json()
    assert att["content_type"] == "image/png" and att["url"].startswith("/assistant/attachments/")

    brain.routes = [route(query="fasting before a cholesterol test")]
    brain.answers = ["The strip shows Metformin 500 mg [P1]. Fast 10 to 12 hours [S1]."]
    brain.verdicts = [verdict()]
    res = await api.client.post(
        f"/assistant/sessions/{sid}/messages",
        json={"text": "", "attachment_ids": [att["id"]]},
        headers=headers,
    )
    assert res.status_code == 200, res.text
    from tests.test_assistant import events

    evs = events(res.text)
    user = evs[0][1]
    done = evs[-1][1]
    # A photo alone gets a default question, and the photo comes back on the message.
    assert user["content"] == "Can you look at this photo?"
    assert [a["id"] for a in user["attachments"]] == [att["id"]]
    # Every model step saw the photo.
    assert brain.images == [("route", 1), ("answer", 1), ("verify", 1)]
    assert "[P1] Your photo" in brain.contexts[0]
    assert done["kind"] == "answer" and "P1" in done["meta"]["citations"]
    photo = next(s for s in done["sources"] if s["label"] == "P1")
    assert photo["kind"] == "photo" and photo["image_url"]

    shown = await api.client.get(photo["image_url"])
    assert shown.status_code == 200 and shown.content == PNG
    assert shown.headers["content-type"] == "image/png"
    assert (
        await api.client.get(photo["image_url"].replace("token=", "token=x"))
    ).status_code == 401

    async with db(api) as s:
        src = await s.scalar(select(AnswerSource).where(AnswerSource.label == "P1"))
        assert src is not None and str(src.document_id) == att["id"]
        stored = await s.scalar(select(ChatAttachment))
        assert stored is not None and stored.message_id is not None

    # A photo can only be sent once.
    again = await api.client.post(
        f"/assistant/sessions/{sid}/messages",
        json={"text": "And this?", "attachment_ids": [att["id"]]},
        headers=headers,
    )
    assert again.status_code == 400 and again.json()["error"]["code"] == "image_missing"


async def test_photos_are_checked_and_private(
    api: Harness,
    chat,
    brain: FakeBrain,
    store: FakeStorage,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    assert (await _upload(api, headers, b"%PDF-1.4", "application/pdf")).json()["error"][
        "code"
    ] == "unsupported_image"
    big = await _upload(api, headers, b"\x00" * 3_700_000)
    assert big.status_code == 400 and big.json()["error"]["code"] == "image_too_large"

    mine = (await _upload(api, headers)).json()
    other = await onboarded_patient(api, "photo.other@example.com")
    other_chat = (await api.client.post("/assistant/sessions", headers=other)).json()
    stolen = await api.client.post(
        f"/assistant/sessions/{other_chat['id']}/messages",
        json={"text": "What is this?", "attachment_ids": [mine["id"]]},
        headers=other,
    )
    assert stolen.status_code == 400

    empty = await api.client.post(
        f"/assistant/sessions/{sid}/messages", json={"text": "  "}, headers=headers
    )
    assert empty.status_code == 422
    assert brain.calls == []


async def test_text_questions_still_work_without_photos(
    api: Harness,
    chat,
    brain: FakeBrain,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    brain.routes = [route(query="fasting before a cholesterol test")]
    brain.answers = ["Fast 10 to 12 hours [S1]."]
    brain.verdicts = [verdict()]
    done = (await send(api, headers, sid, "Can I eat before my cholesterol test?"))[-1][1]
    assert done["kind"] == "answer" and done["attachments"] == []
    assert brain.images == [("route", 0), ("answer", 0), ("verify", 0)]
