from fastapi import APIRouter, HTTPException
from sqlalchemy import text

from app.db import Conn

router = APIRouter(tags=["me"])


@router.get("/me")
async def me(conn: Conn) -> dict:
    """Who is signed in: profile, roles, and what they can act on. The app picks its home screen from this."""
    profile = (
        (
            await conn.execute(
                text("""
                select p.id, p.full_name, p.phone, p.preferred_language, p.school_id, s.name as school_name,
                       s.timezone, s.settings, public.local_today(s.id) as today,
                       coalesce(array_agg(r.role::text order by r.role) filter (where r.role is not null), '{}') as roles
                from public.profiles p
                join public.schools s on s.id = p.school_id
                left join public.user_roles r on r.user_id = p.id
                where p.id = auth.uid()
                group by p.id, s.id
            """)
            )
        )
        .mappings()
        .first()
    )
    if profile is None:
        raise HTTPException(403, "No SchoolWarden profile for this login; ask the school office to add you")

    class_sections = (
        (
            await conn.execute(
                text("""
                select s.id, c.name as class_name, s.name as section_name
                from public.sections s join public.classes c on c.id = s.class_id
                where s.class_teacher_id = auth.uid()
                order by c.sort_order, s.name
            """)
            )
        )
        .mappings()
        .all()
    )
    teaching = (
        (
            await conn.execute(
                text("""
                select ta.section_id, c.name as class_name, s.name as section_name,
                       ta.subject_id, sb.name as subject_name
                from public.teacher_assignments ta
                join public.sections s on s.id = ta.section_id
                join public.classes c on c.id = s.class_id
                join public.subjects sb on sb.id = ta.subject_id
                where ta.teacher_id = auth.uid()
                order by c.sort_order, s.name, sb.name
            """)
            )
        )
        .mappings()
        .all()
    )
    children = (
        (
            await conn.execute(
                text("""
                select st.id, st.full_name, ps.relation, ps.consent_given_at is not null as consent_given,
                       e.section_id, c.name as class_name, s.name as section_name
                from public.parent_student ps
                join public.students st on st.id = ps.student_id
                left join public.enrollments e on e.student_id = st.id and e.academic_year_id in (
                  select y.id from public.academic_years y where y.school_id = st.school_id and y.is_current)
                left join public.sections s on s.id = e.section_id
                left join public.classes c on c.id = s.class_id
                where ps.parent_id = auth.uid()
                order by st.full_name
            """)
            )
        )
        .mappings()
        .all()
    )
    return {
        **profile,
        "class_teacher_of": [dict(r) for r in class_sections],
        "teaches": [dict(r) for r in teaching],
        "children": [dict(r) for r in children],
    }
