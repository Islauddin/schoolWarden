-- Row Level Security: who can see and change what.
-- Helper functions are SECURITY DEFINER so policies can look up roles without recursing into RLS.

-- ---------------------------------------------------------------- helpers
create or replace function public.current_school_id() returns uuid
language sql stable security definer set search_path = public as $$
  select school_id from public.profiles where id = auth.uid()
$$;

create or replace function public.has_role(p_role public.app_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = p_role)
$$;

create or replace function public.is_principal() returns boolean
language sql stable as $$ select public.has_role('principal') $$;

create or replace function public.is_office() returns boolean
language sql stable as $$ select public.has_role('principal') or public.has_role('accountant') $$;

create or replace function public.is_class_teacher(p_section uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.sections where id = p_section and class_teacher_id = auth.uid())
$$;

create or replace function public.teaches(p_section uuid, p_subject uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.teacher_assignments
    where teacher_id = auth.uid() and section_id = p_section and subject_id = p_subject
  )
$$;

create or replace function public.teaches_section(p_section uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_class_teacher(p_section) or exists (
    select 1 from public.teacher_assignments where teacher_id = auth.uid() and section_id = p_section
  )
$$;

create or replace function public.is_parent_of(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.parent_student where parent_id = auth.uid() and student_id = p_student)
$$;

create or replace function public.is_self_student(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.students where id = p_student and user_id = auth.uid())
$$;

-- Student sits in a section (current year) that the caller teaches.
create or replace function public.teaches_student(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.enrollments e
    join public.academic_years y on y.id = e.academic_year_id and y.is_current
    where e.student_id = p_student and public.teaches_section(e.section_id)
  )
$$;

create or replace function public.is_class_teacher_of_student(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.enrollments e
    join public.academic_years y on y.id = e.academic_year_id and y.is_current
    where e.student_id = p_student and public.is_class_teacher(e.section_id)
  )
$$;

create or replace function public.local_today(p_school uuid) returns date
language sql stable security definer set search_path = public as $$
  select (now() at time zone coalesce((select timezone from public.schools where id = p_school), 'Asia/Kolkata'))::date
$$;

create or replace function public.assessment_editable_by_me(p_assessment uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.assessments a
    where a.id = p_assessment and a.status = 'draft' and public.teaches(a.section_id, a.subject_id)
  )
$$;

create or replace function public.assessment_staff_visible(p_assessment uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.assessments a
    where a.id = p_assessment
      and (public.is_principal() or public.is_class_teacher(a.section_id) or public.teaches(a.section_id, a.subject_id))
  )
$$;

create or replace function public.assessment_published(p_assessment uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.assessments where id = p_assessment and status = 'published')
$$;

-- ---------------------------------------------------------------- enable RLS everywhere
do $$
declare t text;
begin
  foreach t in array array[
    'schools', 'academic_years', 'profiles', 'user_roles', 'classes', 'sections', 'subjects',
    'teacher_assignments', 'students', 'enrollments', 'parent_student', 'holidays', 'attendance',
    'leave_requests', 'exams', 'assessments', 'marks', 'mark_edit_requests', 'marks_audit',
    'device_tokens', 'notifications'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- school setup tables
create policy schools_read on public.schools for select to authenticated
  using (id = public.current_school_id());
create policy schools_update on public.schools for update to authenticated
  using (id = public.current_school_id() and public.is_principal());

-- Reference data everyone in the school can read; only the principal (or office for holidays) edits.
do $$
declare t text;
begin
  foreach t in array array['academic_years', 'classes', 'sections', 'subjects', 'exams', 'teacher_assignments'] loop
    execute format($f$
      create policy %1$s_read on public.%1$s for select to authenticated
        using (school_id = public.current_school_id());
      create policy %1$s_write on public.%1$s for all to authenticated
        using (school_id = public.current_school_id() and public.is_principal())
        with check (school_id = public.current_school_id() and public.is_principal());
    $f$, t);
  end loop;
end $$;

create policy holidays_read on public.holidays for select to authenticated
  using (school_id = public.current_school_id());
create policy holidays_write on public.holidays for all to authenticated
  using (school_id = public.current_school_id() and public.is_office())
  with check (school_id = public.current_school_id() and public.is_office());

-- ---------------------------------------------------------------- people
-- Parents see only their own profile; staff see the school's profiles.
create policy profiles_read on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or (school_id = public.current_school_id() and (public.is_office() or public.has_role('teacher')))
  );
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and school_id = public.current_school_id());
create policy profiles_office on public.profiles for all to authenticated
  using (school_id = public.current_school_id() and public.is_principal())
  with check (school_id = public.current_school_id() and public.is_principal());

create policy user_roles_read on public.user_roles for select to authenticated
  using (user_id = auth.uid() or (school_id = public.current_school_id() and public.is_principal()));
create policy user_roles_write on public.user_roles for all to authenticated
  using (school_id = public.current_school_id() and public.is_principal())
  with check (school_id = public.current_school_id() and public.is_principal());

-- Students are never deleted: there is no delete policy, only status changes.
create policy students_read on public.students for select to authenticated
  using (
    school_id = public.current_school_id() and (
      public.is_office() or public.teaches_student(id) or public.is_parent_of(id) or public.is_self_student(id)
    )
  );
create policy students_insert on public.students for insert to authenticated
  with check (school_id = public.current_school_id() and public.is_office());
create policy students_update on public.students for update to authenticated
  using (school_id = public.current_school_id() and public.is_office())
  with check (school_id = public.current_school_id() and public.is_office());

create policy enrollments_read on public.enrollments for select to authenticated
  using (
    school_id = public.current_school_id() and (
      public.is_office() or public.teaches_section(section_id)
      or public.is_parent_of(student_id) or public.is_self_student(student_id)
    )
  );
create policy enrollments_write on public.enrollments for all to authenticated
  using (school_id = public.current_school_id() and public.is_office())
  with check (school_id = public.current_school_id() and public.is_office());

create policy parent_student_read on public.parent_student for select to authenticated
  using (
    parent_id = auth.uid()
    or (school_id = public.current_school_id() and (public.is_office() or public.teaches_student(student_id)))
  );
create policy parent_student_write on public.parent_student for all to authenticated
  using (school_id = public.current_school_id() and public.is_office())
  with check (school_id = public.current_school_id() and public.is_office());
-- Parents record their own DPDP consent.
create policy parent_student_consent on public.parent_student for update to authenticated
  using (parent_id = auth.uid()) with check (parent_id = auth.uid());

-- ---------------------------------------------------------------- attendance & leave
create policy attendance_read on public.attendance for select to authenticated
  using (
    school_id = public.current_school_id() and (
      public.is_office() or public.teaches_section(section_id)
      or public.is_parent_of(student_id) or public.is_self_student(student_id)
    )
  );
-- Class teacher marks today only; the principal can correct any day.
create policy attendance_insert on public.attendance for insert to authenticated
  with check (
    school_id = public.current_school_id() and (
      public.is_principal()
      or (public.is_class_teacher(section_id) and date = public.local_today(school_id))
    )
  );
create policy attendance_update on public.attendance for update to authenticated
  using (
    school_id = public.current_school_id() and (
      public.is_principal()
      or (public.is_class_teacher(section_id) and date = public.local_today(school_id))
    )
  )
  with check (
    school_id = public.current_school_id() and (
      public.is_principal()
      or (public.is_class_teacher(section_id) and date = public.local_today(school_id))
    )
  );

create policy leave_read on public.leave_requests for select to authenticated
  using (
    school_id = public.current_school_id() and (
      public.is_office() or public.is_parent_of(student_id) or public.is_class_teacher_of_student(student_id)
    )
  );
create policy leave_insert on public.leave_requests for insert to authenticated
  with check (
    school_id = public.current_school_id() and public.is_parent_of(student_id)
    and requested_by = auth.uid() and status = 'pending'
  );
-- Parents can withdraw (edit) their own pending request; decisions go through decide_leave().
create policy leave_update_parent on public.leave_requests for update to authenticated
  using (requested_by = auth.uid() and status = 'pending')
  with check (requested_by = auth.uid() and status = 'pending' and public.is_parent_of(student_id));

-- ---------------------------------------------------------------- assessments & marks
create policy assessments_read on public.assessments for select to authenticated
  using (
    school_id = public.current_school_id() and (
      public.is_office() or public.teaches_section(section_id) or status = 'published'
    )
  );
create policy assessments_insert on public.assessments for insert to authenticated
  with check (
    school_id = public.current_school_id() and status = 'draft' and public.teaches(section_id, subject_id)
  );
-- Only drafts can be edited; publishing goes through publish_assessment().
create policy assessments_update on public.assessments for update to authenticated
  using (status = 'draft' and public.teaches(section_id, subject_id))
  with check (status = 'draft' and public.teaches(section_id, subject_id));

create policy marks_read on public.marks for select to authenticated
  using (
    school_id = public.current_school_id() and (
      public.assessment_staff_visible(assessment_id)
      or ((public.is_parent_of(student_id) or public.is_self_student(student_id))
          and public.assessment_published(assessment_id))
    )
  );
-- A teacher writes marks only for their own subject + section, and only while it is a draft.
create policy marks_insert on public.marks for insert to authenticated
  with check (school_id = public.current_school_id() and public.assessment_editable_by_me(assessment_id));
create policy marks_update on public.marks for update to authenticated
  using (public.assessment_editable_by_me(assessment_id))
  with check (public.assessment_editable_by_me(assessment_id));
create policy marks_delete on public.marks for delete to authenticated
  using (public.assessment_editable_by_me(assessment_id));

create policy mark_edit_read on public.mark_edit_requests for select to authenticated
  using (school_id = public.current_school_id() and (requested_by = auth.uid() or public.is_principal()));
create policy mark_edit_insert on public.mark_edit_requests for insert to authenticated
  with check (
    school_id = public.current_school_id() and requested_by = auth.uid() and status = 'pending'
    and exists (
      select 1 from public.marks m join public.assessments a on a.id = m.assessment_id
      where m.id = mark_id and a.status = 'published' and public.teaches(a.section_id, a.subject_id)
    )
  );

create policy marks_audit_read on public.marks_audit for select to authenticated
  using (
    school_id = public.current_school_id() and (
      public.is_principal()
      or exists (select 1 from public.marks m where m.id = mark_id and public.assessment_staff_visible(m.assessment_id))
    )
  );

-- ---------------------------------------------------------------- notifications
create policy device_tokens_own on public.device_tokens for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy notifications_read on public.notifications for select to authenticated
  using (recipient_id = auth.uid() or (school_id = public.current_school_id() and public.is_principal()));
create policy notifications_mark_read on public.notifications for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
