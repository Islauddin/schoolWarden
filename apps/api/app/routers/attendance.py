from datetime import date
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text

from app import notify
from app.db import Conn, as_system

router = APIRouter(tags=["attendance"])


class RegisterIn(BaseModel):
    section_id: UUID
    date: date
    present_student_ids: list[UUID] = Field(
        description="Ticked students; everyone else in the section is absent"
    )


@router.post("/attendance/register")
async def submit_register(body: RegisterIn, conn: Conn) -> dict:
    """Tick register: ticked = present, blank = absent, approved leave is kept. Re-submitting overwrites."""
    rows = (
        (
            await conn.execute(
                text(
                    "select student_id, status::text from public.submit_register(:s, :d, cast(:p as uuid[]))"
                ),
                {"s": body.section_id, "d": body.date, "p": body.present_student_ids},
            )
        )
        .mappings()
        .all()
    )
    await as_system(conn)
    alerts = await notify.absent_alerts(conn, body.section_id, body.date)
    counts = {s: sum(r["status"] == s for r in rows) for s in ("present", "absent", "leave")}
    return {
        "date": body.date,
        "counts": counts,
        "students": [dict(r) for r in rows],
        "absent_alerts_queued": alerts,
    }


@router.get("/students/{student_id}/attendance-summary")
async def attendance_summary(student_id: UUID, conn: Conn, from_date: date, to_date: date) -> dict:
    if to_date < from_date:
        raise HTTPException(422, "to_date is before from_date")
    return dict(
        (
            await conn.execute(
                text("select * from public.attendance_summary(:s, :f, :t)"),
                {"s": student_id, "f": from_date, "t": to_date},
            )
        )
        .mappings()
        .one()
    )
