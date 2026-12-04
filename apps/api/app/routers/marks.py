from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import text

from app import notify
from app.db import Conn, as_system

router = APIRouter(tags=["marks"])


class AssessmentIn(BaseModel):
    exam_id: UUID
    section_id: UUID
    subject_id: UUID
    max_marks: Decimal = Field(gt=0, le=1000)


class MarkIn(BaseModel):
    student_id: UUID
    score: Decimal | None = Field(default=None, ge=0)
    is_absent: bool = False
    remarks: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _score_or_absent(self):
        if self.is_absent:
            self.score = None
        elif self.score is None:
            raise ValueError("score is required unless is_absent")
        return self


class MarksIn(BaseModel):
    marks: list[MarkIn] = Field(min_length=1)


class EditRequestIn(BaseModel):
    mark_id: UUID
    new_score: Decimal | None = Field(default=None, ge=0)
    new_is_absent: bool = False
    reason: str = Field(min_length=3, max_length=500)

    @model_validator(mode="after")
    def _score_or_absent(self):
        if self.new_is_absent:
            self.new_score = None
        elif self.new_score is None:
            raise ValueError("new_score is required unless new_is_absent")
        return self


class Decision(BaseModel):
    approve: bool


@router.post("/assessments", status_code=201)
async def create_assessment(body: AssessmentIn, conn: Conn) -> dict:
    """A subject teacher opens a draft for their own section + subject."""
    return dict(
        (
            await conn.execute(
                text("""
                    insert into public.assessments (school_id, exam_id, section_id, subject_id, max_marks)
                    values (public.current_school_id(), :exam, :section, :subject, :max)
                    returning id, exam_id, section_id, subject_id, max_marks, status::text
                """),
                {
                    "exam": body.exam_id,
                    "section": body.section_id,
                    "subject": body.subject_id,
                    "max": body.max_marks,
                },
            )
        )
        .mappings()
        .one()
    )


@router.put("/assessments/{assessment_id}/marks")
async def save_marks(assessment_id: UUID, body: MarksIn, conn: Conn) -> dict:
    """Save (insert or overwrite) marks on a draft. Only the subject teacher can; published marks are locked."""
    status = (
        await conn.execute(
            text("select status::text from public.assessments where id = :id"), {"id": assessment_id}
        )
    ).scalar()
    if status is None:
        raise HTTPException(404, "Assessment not found")
    if status == "published":
        raise HTTPException(409, "Marks are published and locked; raise an edit request instead")
    await conn.execute(
        text("""
            insert into public.marks (school_id, assessment_id, student_id, score, is_absent, remarks)
            select a.school_id, a.id, :student, :score, :absent, :remarks
            from public.assessments a where a.id = :aid
            on conflict (assessment_id, student_id) do update
              set score = excluded.score, is_absent = excluded.is_absent, remarks = excluded.remarks
        """),
        [
            {
                "aid": assessment_id,
                "student": m.student_id,
                "score": m.score,
                "absent": m.is_absent,
                "remarks": m.remarks,
            }
            for m in body.marks
        ],
    )
    saved = (
        await conn.execute(
            text("select count(*) from public.marks where assessment_id = :id"), {"id": assessment_id}
        )
    ).scalar()
    return {"assessment_id": assessment_id, "saved": len(body.marks), "marks_entered": saved}


@router.post("/assessments/{assessment_id}/publish")
async def publish(assessment_id: UUID, conn: Conn) -> dict:
    """Publish and lock. Refused while any active student has no mark. Parents are notified."""
    row = (
        (
            await conn.execute(
                text("select id, status::text, published_at from public.publish_assessment(:id)"),
                {"id": assessment_id},
            )
        )
        .mappings()
        .one()
    )
    await as_system(conn)
    queued = await notify.result_published(conn, assessment_id)
    return {**row, "parent_alerts_queued": queued}


@router.post("/mark-edit-requests", status_code=201)
async def request_mark_edit(body: EditRequestIn, conn: Conn) -> dict:
    """The subject teacher asks the principal to change a published mark."""
    return dict(
        (
            await conn.execute(
                text("""
                    insert into public.mark_edit_requests (school_id, mark_id, new_score, new_is_absent, reason)
                    values (public.current_school_id(), :mark, :score, :absent, :reason)
                    returning id, mark_id, new_score, new_is_absent, reason, status::text
                """),
                {
                    "mark": body.mark_id,
                    "score": body.new_score,
                    "absent": body.new_is_absent,
                    "reason": body.reason,
                },
            )
        )
        .mappings()
        .one()
    )


@router.post("/mark-edit-requests/{request_id}/decision")
async def decide_mark_edit(request_id: UUID, body: Decision, conn: Conn) -> dict:
    """Principal only. Approval changes the mark and writes the audit row."""
    return dict(
        (
            await conn.execute(
                text("select id, mark_id, status::text, decided_at from public.decide_mark_edit(:id, :ok)"),
                {"id": request_id, "ok": body.approve},
            )
        )
        .mappings()
        .one()
    )


@router.get("/students/{student_id}/rank")
async def rank(student_id: UUID, exam_id: UUID, conn: Conn) -> dict:
    """Rank in section over published subjects, shown as the school's rank_display setting says."""
    row = (
        (
            await conn.execute(
                text("select * from public.student_exam_rank(:s, :e)"), {"s": student_id, "e": exam_id}
            )
        )
        .mappings()
        .first()
    )
    if row is None:
        raise HTTPException(404, "No published marks for this student in this exam yet")
    return dict(row)
