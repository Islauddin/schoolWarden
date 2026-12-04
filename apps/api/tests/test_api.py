"""End-to-end flows through the API as each seeded user. Tests in this file run in order and build on each other."""

import pytest

from tests.conftest import (
    AARAV,
    CLASS_TEACHER,
    DIYA,
    ENGLISH,
    ENGLISH_TEACHER,
    KABIR,
    MATHS,
    MEERA,
    PARENT_AARAV,
    PARENT_DIYA_KABIR,
    PRINCIPAL,
    ROHAN,
    SECTION_7A,
    UNIT_TEST_1,
)

pytestmark = pytest.mark.anyio
MONDAY = "2026-11-02"
state: dict = {}


async def test_health_and_auth(api):
    client = api(PRINCIPAL)
    assert (await client.get("/health")).json() == {"status": "ok"}
    client.headers.pop("Authorization")
    assert (await client.get("/me")).status_code == 401
    client.headers["Authorization"] = "Bearer not-a-jwt"
    assert (await client.get("/me")).status_code == 401


async def test_me(api):
    me = (await api(PRINCIPAL).get("/me")).json()
    assert me["full_name"] == "Sunita Mishra" and me["roles"] == ["principal"]

    me = (await api(CLASS_TEACHER).get("/me")).json()
    assert [s["id"] for s in me["class_teacher_of"]] == [SECTION_7A]
    assert {t["subject_name"] for t in me["teaches"]} == {"Maths", "Science"}

    me = (await api(PARENT_DIYA_KABIR).get("/me")).json()
    assert [c["full_name"] for c in me["children"]] == ["Diya Verma", "Kabir Verma"]
    assert all(c["section_id"] == SECTION_7A for c in me["children"])


async def test_register_and_absent_alert(api):
    body = {"section_id": SECTION_7A, "date": MONDAY, "present_student_ids": [DIYA, KABIR, MEERA, ROHAN]}
    # Only the class teacher (today only) or the principal (any day) can mark.
    assert (await api(ENGLISH_TEACHER).post("/attendance/register", json=body)).status_code == 403
    assert (await api(CLASS_TEACHER).post("/attendance/register", json=body)).status_code == 403

    r = await api(PRINCIPAL).post("/attendance/register", json=body)
    assert r.status_code == 200, r.text
    assert r.json()["counts"] == {"present": 4, "absent": 1, "leave": 0}
    assert r.json()["absent_alerts_queued"] == 1  # Aarav's mother

    again = (await api(PRINCIPAL).post("/attendance/register", json=body)).json()
    assert again["absent_alerts_queued"] == 0  # no duplicate alert on re-submit


async def test_register_refuses_off_days(api):
    for day in ("2026-11-01", "2026-10-02"):  # Sunday, Gandhi Jayanti
        r = await api(PRINCIPAL).post(
            "/attendance/register", json={"section_id": SECTION_7A, "date": day, "present_student_ids": []}
        )
        assert r.status_code == 409 and r.json()["detail"].startswith("ATTENDANCE_ON_")


async def test_attendance_summary(api):
    url = f"/students/{AARAV}/attendance-summary?from_date={MONDAY}&to_date={MONDAY}"
    s = (await api(PARENT_AARAV).get(url)).json()
    assert s["absent"] == 1 and s["attendance_pct"] == "0.0"
    # Another parent can't see Aarav at all.
    assert (await api(PARENT_DIYA_KABIR).get(url)).status_code == 404


async def test_leave_flow(api):
    body = {"student_id": AARAV, "from_date": "2026-11-09", "to_date": "2026-11-10", "reason": "Fever"}
    assert (await api(PARENT_DIYA_KABIR).post("/leave-requests", json=body)).status_code == 403
    r = await api(PARENT_AARAV).post("/leave-requests", json=body)
    assert r.status_code == 201, r.text
    req = r.json()["id"]

    decision = {"approve": True}
    assert (
        await api(ENGLISH_TEACHER).post(f"/leave-requests/{req}/decision", json=decision)
    ).status_code == 403
    r = await api(CLASS_TEACHER).post(f"/leave-requests/{req}/decision", json=decision)
    assert r.status_code == 200 and r.json()["status"] == "approved"
    assert (
        await api(CLASS_TEACHER).post(f"/leave-requests/{req}/decision", json=decision)
    ).status_code == 409


async def test_marks_draft_publish_lock(api):
    teacher = api(ENGLISH_TEACHER)
    new = {"exam_id": UNIT_TEST_1, "section_id": SECTION_7A, "max_marks": 100}
    assert (await teacher.post("/assessments", json={**new, "subject_id": MATHS})).status_code == 403
    r = await teacher.post("/assessments", json={**new, "subject_id": ENGLISH})
    assert r.status_code == 201, r.text
    aid = state["assessment"] = r.json()["id"]

    marks = [{"student_id": s, "score": sc} for s, sc in ((AARAV, 72), (DIYA, 88), (KABIR, 65), (MEERA, 91))]
    r = await teacher.put(f"/assessments/{aid}/marks", json={"marks": marks})
    assert r.json()["marks_entered"] == 4
    # The Maths class teacher can see the draft but can't write English marks.
    r = await api(CLASS_TEACHER).put(f"/assessments/{aid}/marks", json={"marks": marks[:1]})
    assert r.status_code == 403
    r = await teacher.put(f"/assessments/{aid}/marks", json={"marks": [{"student_id": ROHAN, "score": 101}]})
    assert r.status_code == 409 and "SCORE_ABOVE_MAX" in r.json()["detail"]

    r = await teacher.post(f"/assessments/{aid}/publish")
    assert r.status_code == 409 and "MARKS_INCOMPLETE" in r.json()["detail"], r.text
    await teacher.put(f"/assessments/{aid}/marks", json={"marks": [{"student_id": ROHAN, "is_absent": True}]})
    r = await teacher.post(f"/assessments/{aid}/publish")
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "published" and r.json()["parent_alerts_queued"] == 3

    r = await teacher.put(f"/assessments/{aid}/marks", json={"marks": marks[:1]})
    assert r.status_code == 409  # locked


async def test_rank(api):
    r = await api(PARENT_AARAV).get(f"/students/{AARAV}/rank?exam_id={UNIT_TEST_1}")
    assert r.status_code == 200 and r.json()["display"] == "exact" and r.json()["out_of"] == 5
    assert (await api(PARENT_AARAV).get(f"/students/{DIYA}/rank?exam_id={UNIT_TEST_1}")).status_code == 403


async def test_mark_edit_needs_principal(api):
    # Find Aarav's English mark the way the app would: read it directly under RLS.
    from sqlalchemy import text

    from app.db import user_tx

    async with user_tx({"sub": ENGLISH_TEACHER, "role": "authenticated"}) as conn:
        mark_id = (
            await conn.execute(
                text("select id from public.marks where assessment_id = :a and student_id = :s"),
                {"a": state["assessment"], "s": AARAV},
            )
        ).scalar_one()

    body = {"mark_id": str(mark_id), "new_score": 75, "reason": "Missed page 3 while totalling"}
    r = await api(ENGLISH_TEACHER).post("/mark-edit-requests", json=body)
    assert r.status_code == 201, r.text
    req = r.json()["id"]

    assert (
        await api(ENGLISH_TEACHER).post(f"/mark-edit-requests/{req}/decision", json={"approve": True})
    ).status_code == 403
    r = await api(PRINCIPAL).post(f"/mark-edit-requests/{req}/decision", json={"approve": True})
    assert r.status_code == 200 and r.json()["status"] == "approved"
