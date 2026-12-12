"""Booking in the chat when the patient wants choices: several doctors, or several times
with a doctor they named; confirming one of them."""

from app.modules.assistant.llm import BookingRequest
from tests.conftest import Harness
from tests.helpers import approved_doctor
from tests.test_assistant import FakeBrain, route, send

pytest_plugins = ["tests.test_assistant"]


def _ask(**kw) -> BookingRequest:  # type: ignore[no-untyped-def]
    return BookingRequest(
        specialty=kw.get("specialty"),
        date=None,
        part_of_day="any",
        consultation_type="any",
        reason=None,
        options=kw.get("options", True),
        doctor_name=kw.get("doctor_name"),
    )


async def test_patient_sees_several_doctors_and_books_one(
    api: Harness,
    chat,
    brain: FakeBrain,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    await approved_doctor(
        api, "opt.rohan@example.com", name="Dr Rohan Mehta", specialty="endocrinology"
    )
    await approved_doctor(
        api, "opt.meera@example.com", name="Dr Meera Iyer", specialty="general_medicine"
    )
    brain.routes = [route("booking", booking=_ask())]
    done = (await send(api, headers, sid, "can you show all other doctors?"))[-1][1]
    assert done["kind"] == "booking"
    choices = done["meta"]["booking_options"]
    assert sorted(c["doctor_name"] for c in choices) == ["Dr Meera Iyer", "Dr Rohan Mehta"]
    assert all(c["status"] == "proposed" for c in choices)
    assert "Tap one to book it" in done["content"]

    # Confirming needs to say which one.
    vague = await api.client.post(f"/assistant/messages/{done['id']}/confirm", headers=headers)
    assert vague.status_code == 409 and vague.json()["error"]["code"] == "choose_option"
    ok = await api.client.post(
        f"/assistant/messages/{done['id']}/confirm?option=1", headers=headers
    )
    assert ok.status_code == 200, ok.text
    after = ok.json()["meta"]["booking_options"]
    assert after[1]["status"] == "booked" and after[0]["status"] == "proposed"
    visits = (await api.client.get("/appointments?scope=upcoming", headers=headers)).json()
    assert len(visits) == 1 and visits[0]["doctor"]["full_name"] == choices[1]["doctor_name"]
    # Only one choice can be booked.
    again = await api.client.post(
        f"/assistant/messages/{done['id']}/confirm?option=0", headers=headers
    )
    assert again.status_code == 200
    assert len((await api.client.get("/appointments?scope=upcoming", headers=headers)).json()) == 1


async def test_a_named_doctor_gets_several_times(
    api: Harness,
    chat,
    brain: FakeBrain,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    await approved_doctor(api, "opt2.rohan@example.com", name="Dr Rohan Mehta")
    await approved_doctor(
        api, "opt2.meera@example.com", name="Dr Meera Iyer", specialty="general_medicine"
    )
    brain.routes = [route("booking", booking=_ask(doctor_name="Meera"))]
    done = (await send(api, headers, sid, "what times does Dr Meera have?"))[-1][1]
    times = done["meta"]["booking_options"]
    assert len(times) >= 2 and {c["doctor_name"] for c in times} == {"Dr Meera Iyer"}
    assert done["content"].startswith("These are Dr Meera Iyer's next free times")

    # A single proposal can also be for a named doctor.
    brain.routes = [route("booking", booking=_ask(doctor_name="Rohan Mehta", options=False))]
    one = (await send(api, headers, sid, "book me with Dr Rohan Mehta"))[-1][1]
    assert one["meta"]["booking"]["doctor_name"] == "Dr Rohan Mehta"

    brain.routes = [route("booking", booking=_ask(doctor_name="Gupta", options=False))]
    nobody = (await send(api, headers, sid, "book me with Dr Gupta"))[-1][1]
    # No such doctor: say so, and offer the doctors who are free instead.
    assert nobody["kind"] == "booking" and "Gupta" in nobody["content"]
    assert nobody["meta"]["booking_options"]


async def test_no_doctor_of_that_kind_offers_whoever_is_free(
    api: Harness,
    chat,
    brain: FakeBrain,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    await approved_doctor(api, "fb.rohan@example.com", name="Dr Rohan Mehta")
    brain.routes = [route("booking", booking=_ask(specialty="family_medicine", options=False))]
    done = (await send(api, headers, sid, "can you schedule a doctor visit?"))[-1][1]
    assert done["kind"] == "booking"
    assert {c["doctor_name"] for c in done["meta"]["booking_options"]} == {"Dr Rohan Mehta"}
    assert "instead" in done["content"]


async def test_thanks_gets_a_friendly_reply_with_the_next_visit(
    api: Harness,
    chat,
    brain: FakeBrain,  # type: ignore[no-untyped-def]
) -> None:
    headers, sid = chat
    await approved_doctor(api, "ty.rohan@example.com", name="Dr Rohan Mehta")
    brain.routes = [route("booking", booking=_ask(options=False))]
    proposal = (await send(api, headers, sid, "book a doctor"))[-1][1]
    await api.client.post(f"/assistant/messages/{proposal['id']}/confirm", headers=headers)
    brain.routes = [route("thanks")]
    done = (await send(api, headers, sid, "done booked"))[-1][1]
    assert done["kind"] == "info"
    assert done["content"].startswith("Glad that's sorted.")
    assert "Your next visit is with Dr Rohan Mehta" in done["content"]
