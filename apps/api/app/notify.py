"""Queue parent notifications. Rows land in `notifications` with status 'queued';
a dispatcher (FCM / WhatsApp / SMS) sends them later.

Users can't insert notifications under RLS, so these run after `as_system()` in the caller's transaction:
the alert is queued only if the action itself commits.
"""

from datetime import date
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection


async def absent_alerts(conn: AsyncConnection, section_id: UUID, day: date) -> int:
    """One alert per parent per absent child per day; re-submitting the register doesn't repeat it."""
    result = await conn.execute(
        text("""
            insert into public.notifications (school_id, recipient_id, channel, template, payload)
            select a.school_id, ps.parent_id, 'push', 'absent_alert',
                   jsonb_build_object('student_id', st.id, 'student_name', st.full_name, 'date', a.date)
            from public.attendance a
            join public.students st on st.id = a.student_id
            join public.parent_student ps on ps.student_id = a.student_id
            where a.section_id = :section and a.date = :day and a.status = 'absent'
              and not exists (
                select 1 from public.notifications n
                where n.recipient_id = ps.parent_id and n.template = 'absent_alert'
                  and n.payload ->> 'student_id' = st.id::text and n.payload ->> 'date' = a.date::text
              )
        """),
        {"section": section_id, "day": day},
    )
    return result.rowcount


async def leave_decided(conn: AsyncConnection, request_id: UUID) -> None:
    await conn.execute(
        text("""
            insert into public.notifications (school_id, recipient_id, channel, template, payload)
            select r.school_id, r.requested_by, 'push', 'leave_' || r.status,
                   jsonb_build_object('request_id', r.id, 'student_id', st.id, 'student_name', st.full_name,
                                      'from_date', r.from_date, 'to_date', r.to_date)
            from public.leave_requests r join public.students st on st.id = r.student_id
            where r.id = :id
        """),
        {"id": request_id},
    )


async def result_published(conn: AsyncConnection, assessment_id: UUID) -> int:
    result = await conn.execute(
        text("""
            insert into public.notifications (school_id, recipient_id, channel, template, payload)
            select a.school_id, ps.parent_id, 'push', 'result_published',
                   jsonb_build_object('assessment_id', a.id, 'student_id', st.id, 'student_name', st.full_name,
                                      'exam', x.name, 'subject', sb.name)
            from public.assessments a
            join public.exams x on x.id = a.exam_id
            join public.subjects sb on sb.id = a.subject_id
            join public.marks m on m.assessment_id = a.id
            join public.students st on st.id = m.student_id
            join public.parent_student ps on ps.student_id = st.id
            where a.id = :id
        """),
        {"id": assessment_id},
    )
    return result.rowcount
