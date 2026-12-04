from datetime import date
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import text

from app import notify
from app.db import Conn, as_system

router = APIRouter(tags=["leave"])


class LeaveIn(BaseModel):
    student_id: UUID
    from_date: date
    to_date: date
    reason: str = Field(min_length=3, max_length=500)

    @model_validator(mode="after")
    def _range(self):
        if self.to_date < self.from_date:
            raise ValueError("to_date is before from_date")
        return self


class Decision(BaseModel):
    approve: bool


@router.post("/leave-requests", status_code=201)
async def request_leave(body: LeaveIn, conn: Conn) -> dict:
    """A parent asks for leave for their own child (RLS rejects anyone else)."""
    return dict(
        (
            await conn.execute(
                text("""
                    insert into public.leave_requests (school_id, student_id, from_date, to_date, reason)
                    values (public.current_school_id(), :student, :f, :t, :reason)
                    returning id, student_id, from_date, to_date, reason, status::text
                """),
                {"student": body.student_id, "f": body.from_date, "t": body.to_date, "reason": body.reason},
            )
        )
        .mappings()
        .one()
    )


@router.post("/leave-requests/{request_id}/decision")
async def decide_leave(request_id: UUID, body: Decision, conn: Conn) -> dict:
    """Class teacher or principal. Approval pre-marks the working days in the range as leave."""
    row = (
        (
            await conn.execute(
                text("select id, student_id, status::text, decided_at from public.decide_leave(:id, :ok)"),
                {"id": request_id, "ok": body.approve},
            )
        )
        .mappings()
        .one()
    )
    await as_system(conn)
    await notify.leave_decided(conn, request_id)
    return dict(row)
