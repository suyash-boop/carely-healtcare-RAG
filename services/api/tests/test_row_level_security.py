"""Row-level security: Postgres keeps patients' rows apart even where the API has no check.

These tests query the tables directly, with no patient filter, acting as a given user, the
way a missed check in a new endpoint would. The suite connects as the restricted
carely_app role, so the policies apply exactly as they do in a deployment.
"""

from datetime import datetime

import pytest
from sqlalchemy import func, select, text, update
from sqlalchemy.exc import DBAPIError

from app.core import rls
from app.modules.identity.models import User
from app.modules.patients.models import Allergy, Patient
from app.modules.scheduling.models import Appointment
from tests.conftest import Harness
from tests.helpers import approved_doctor, db, onboarded_patient, slot_at


async def _book(api: Harness, headers: dict[str, str], doctor_id: str, when: str) -> None:
    res = await api.client.post(
        "/appointments", json={"doctor_id": doctor_id, "starts_at": when}, headers=headers
    )
    assert res.status_code == 201, res.text


async def _two_patients_with_visits(api: Harness) -> tuple[str, dict, dict]:
    doctor_id = await approved_doctor(api, "rls.dr@example.com")
    a = await onboarded_patient(api, "rls.a@example.com")
    b = await onboarded_patient(api, "rls.b@example.com")
    await _book(api, a, doctor_id, slot_at(3, 10))
    await _book(api, b, doctor_id, slot_at(3, 11))
    return doctor_id, a, b


async def test_the_app_connects_as_a_role_that_cannot_bypass_policies(api: Harness) -> None:
    async with db(api) as s:
        row = (
            await s.execute(
                text(
                    "SELECT current_user::text, rolsuper, rolbypassrls "
                    "FROM pg_roles WHERE rolname = current_user"
                )
            )
        ).one()
    assert tuple(row) == (rls.APP_ROLE, False, False)


async def test_every_table_with_patient_data_has_a_policy(api: Harness) -> None:
    async with db(api) as s:
        with_patient = set(
            (
                await s.scalars(
                    text(
                        "SELECT table_name::text FROM information_schema.columns "
                        "WHERE table_schema = 'public' AND column_name = 'patient_id'"
                    )
                )
            ).all()
        )
        protected = set(
            (
                await s.scalars(
                    text(
                        "SELECT relname::text FROM pg_class WHERE relrowsecurity AND relkind = 'r'"
                    )
                )
            ).all()
        )
    assert with_patient <= rls.covered_tables(), with_patient - rls.covered_tables()
    assert rls.covered_tables() <= protected, rls.covered_tables() - protected


async def test_a_patient_reads_only_their_own_rows(api: Harness) -> None:
    await _two_patients_with_visits(api)
    async with db(api) as s:
        b_patient = await s.scalar(
            select(Patient.id)
            .join(User, User.id == Patient.user_id)
            .where(User.email == "rls.b@example.com")
        )
        a_user = await s.scalar(select(User).where(User.email == "rls.a@example.com"))
        await rls.act_as(s, a_user)

        # No patient filter at all: Postgres returns only patient A's rows.
        patients = (await s.scalars(select(Patient))).all()
        visits = (await s.scalars(select(Appointment))).all()
        assert len(patients) == 1 and patients[0].user_id == a_user.id
        assert len(visits) == 1 and visits[0].patient_id == patients[0].id

        # Changing another patient's rows finds nothing to change.
        changed = await s.execute(
            update(Appointment).where(Appointment.patient_id == b_patient).values(reason="x")
        )
        assert changed.rowcount == 0

        # Adding a row to another patient's record is refused.
        with pytest.raises(DBAPIError, match="row-level security"):
            async with s.begin_nested():
                s.add(
                    Allergy(
                        patient_id=b_patient,
                        substance="Penicillin",
                        category="medicine",
                        severity="severe",
                    )
                )
                await s.flush()


async def test_staff_see_every_patient_and_signed_out_requests_see_none(api: Harness) -> None:
    await _two_patients_with_visits(api)
    async with db(api) as s:
        doctor = await s.scalar(select(User).where(User.email == "rls.dr@example.com"))
        await rls.act_as(s, doctor)
        assert await s.scalar(select(func.count()).select_from(Appointment)) == 2

        await rls.set_context(s, rls.ANONYMOUS)
        assert await s.scalar(select(func.count()).select_from(Appointment)) == 0
        assert await s.scalar(select(func.count()).select_from(Patient)) == 0


async def test_free_slots_still_account_for_other_patients_visits(api: Harness) -> None:
    doctor_id, _a, b = await _two_patients_with_visits(api)
    day = datetime.fromisoformat(slot_at(3, 10)).date().isoformat()
    res = await api.client.get(
        f"/doctors/{doctor_id}/slots", params={"start": day, "days": 1}, headers=b
    )
    labels = [s["time_label"] for s in res.json()["days"][0]["slots"]]
    # Patient B can't read A's 10:00 visit, but the slot is still shown as taken.
    assert "10:00" not in labels and "11:00" not in labels and "10:30" in labels


async def test_the_audit_log_cannot_be_changed_or_emptied(api: Harness) -> None:
    async with db(api) as s:
        for statement in (
            "UPDATE audit_events SET action = 'edited'",
            "DELETE FROM audit_events",
            "TRUNCATE audit_events",
        ):
            with pytest.raises(DBAPIError, match="permission denied"):
                async with s.begin_nested():
                    await s.execute(text(statement))
