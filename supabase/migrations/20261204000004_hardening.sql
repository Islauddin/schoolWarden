-- Hardening from the Supabase security + performance advisors (run on the dev project, 2026-12-04).

-- ---------------------------------------------------------------- 1. fixed search_path on every function
alter function public.set_updated_audit() set search_path = public;
alter procedure public.add_audit(regclass) set search_path = public;
alter function public.guard_attendance_date() set search_path = public;
alter function public.guard_mark_score() set search_path = public;
alter function public.guard_parent_student_update() set search_path = public;
alter function public.guard_profile_update() set search_path = public;
alter function public.guard_notification_update() set search_path = public;
alter function public.is_principal() set search_path = public;
alter function public.is_office() set search_path = public;

-- ---------------------------------------------------------------- 2. signed-out callers can't run our functions
-- Every function here assumes a signed-in user; the anon key has no business calling them over /rest/v1/rpc.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in (
        'current_school_id', 'has_role', 'is_principal', 'is_office', 'is_class_teacher', 'teaches',
        'teaches_section', 'is_parent_of', 'is_self_student', 'teaches_student', 'is_class_teacher_of_student',
        'local_today', 'assessment_editable_by_me', 'assessment_staff_visible', 'assessment_published',
        'submit_register', 'attendance_summary', 'decide_leave', 'publish_assessment', 'decide_mark_edit',
        'student_exam_rank', 'set_updated_audit', 'guard_attendance_date', 'guard_mark_score',
        'guard_parent_student_update', 'guard_profile_update', 'guard_notification_update'
      )
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;
revoke execute on procedure public.add_audit(regclass) from public, anon, authenticated;

-- Supabase's "auto-enable RLS" event-trigger function (hosted projects only); the event trigger still fires.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- ---------------------------------------------------------------- 3. evaluate auth.uid() once per query, not per row
alter policy profiles_read on public.profiles
  using (
    id = (select auth.uid())
    or (school_id = public.current_school_id() and (public.is_office() or public.has_role('teacher')))
  );
alter policy profiles_update_self on public.profiles
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and school_id = public.current_school_id());
alter policy user_roles_read on public.user_roles
  using (user_id = (select auth.uid()) or (school_id = public.current_school_id() and public.is_principal()));
alter policy parent_student_read on public.parent_student
  using (
    parent_id = (select auth.uid())
    or (school_id = public.current_school_id() and (public.is_office() or public.teaches_student(student_id)))
  );
alter policy parent_student_consent on public.parent_student
  using (parent_id = (select auth.uid())) with check (parent_id = (select auth.uid()));
alter policy leave_insert on public.leave_requests
  with check (
    school_id = public.current_school_id() and public.is_parent_of(student_id)
    and requested_by = (select auth.uid()) and status = 'pending'
  );
alter policy leave_update_parent on public.leave_requests
  using (requested_by = (select auth.uid()) and status = 'pending')
  with check (requested_by = (select auth.uid()) and status = 'pending' and public.is_parent_of(student_id));
alter policy mark_edit_read on public.mark_edit_requests
  using (school_id = public.current_school_id() and (requested_by = (select auth.uid()) or public.is_principal()));
alter policy mark_edit_insert on public.mark_edit_requests
  with check (
    school_id = public.current_school_id() and requested_by = (select auth.uid()) and status = 'pending'
    and exists (
      select 1 from public.marks m join public.assessments a on a.id = m.assessment_id
      where m.id = mark_id and a.status = 'published' and public.teaches(a.section_id, a.subject_id)
    )
  );
alter policy device_tokens_own on public.device_tokens
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy notifications_read on public.notifications
  using (recipient_id = (select auth.uid()) or (school_id = public.current_school_id() and public.is_principal()));
alter policy notifications_mark_read on public.notifications
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));

-- ---------------------------------------------------------------- 4. one SELECT policy per table
-- "for all" write policies also applied to SELECT, so Postgres evaluated two policies on every read.
-- Split them into insert / update / delete; reads stay with each table's *_read policy.
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('academic_years', 'academic_years_write', 'school_id = public.current_school_id() and public.is_principal()'),
      ('classes', 'classes_write', 'school_id = public.current_school_id() and public.is_principal()'),
      ('sections', 'sections_write', 'school_id = public.current_school_id() and public.is_principal()'),
      ('subjects', 'subjects_write', 'school_id = public.current_school_id() and public.is_principal()'),
      ('exams', 'exams_write', 'school_id = public.current_school_id() and public.is_principal()'),
      ('teacher_assignments', 'teacher_assignments_write', 'school_id = public.current_school_id() and public.is_principal()'),
      ('holidays', 'holidays_write', 'school_id = public.current_school_id() and public.is_office()'),
      ('enrollments', 'enrollments_write', 'school_id = public.current_school_id() and public.is_office()'),
      ('parent_student', 'parent_student_write', 'school_id = public.current_school_id() and public.is_office()'),
      ('user_roles', 'user_roles_write', 'school_id = public.current_school_id() and public.is_principal()'),
      ('profiles', 'profiles_office', 'school_id = public.current_school_id() and public.is_principal()')
    ) as v (tbl, old_policy, expr)
  loop
    execute format('drop policy %I on public.%I', t.old_policy, t.tbl);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t.tbl || '_insert', t.tbl, t.expr);
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t.tbl || '_update', t.tbl, t.expr, t.expr);
    execute format('create policy %I on public.%I for delete to authenticated using (%s)', t.tbl || '_delete', t.tbl, t.expr);
  end loop;
end $$;

-- ---------------------------------------------------------------- 5. indexes for foreign keys the app joins on
create index if not exists assessments_section_subject_idx on public.assessments (section_id, subject_id);
create index if not exists marks_student_idx on public.marks (student_id);
create index if not exists mark_edit_requests_mark_idx on public.mark_edit_requests (mark_id);
create index if not exists marks_audit_mark_idx on public.marks_audit (mark_id);
create index if not exists sections_class_teacher_idx on public.sections (class_teacher_id);
create index if not exists sections_year_idx on public.sections (academic_year_id);
create index if not exists enrollments_year_idx on public.enrollments (academic_year_id);
create index if not exists students_user_idx on public.students (user_id);
create index if not exists device_tokens_user_idx on public.device_tokens (user_id);
create index if not exists teacher_assignments_subject_idx on public.teacher_assignments (subject_id);
create index if not exists leave_requests_requested_by_idx on public.leave_requests (requested_by);
