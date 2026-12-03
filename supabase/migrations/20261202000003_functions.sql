-- Business functions called by the API (and safe to call directly: each checks the caller).

-- ---------------------------------------------------------------- column guards
-- RLS decides which rows a user may update; these triggers stop them changing columns they must not touch.

-- Parents may only record consent on their link row, never re-point it at another child.
create or replace function public.guard_parent_student_update() returns trigger
language plpgsql as $$
begin
  if not public.is_office() and (
    new.parent_id is distinct from old.parent_id or new.student_id is distinct from old.student_id
    or new.school_id is distinct from old.school_id or new.relation is distinct from old.relation
    or new.is_primary is distinct from old.is_primary
  ) then
    raise exception 'FORBIDDEN_COLUMN: only consent fields can be changed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger trg_parent_student_guard before update on public.parent_student
  for each row execute function public.guard_parent_student_update();

-- Users editing their own profile can't change school, active flag or role-like fields.
create or replace function public.guard_profile_update() returns trigger
language plpgsql as $$
begin
  if not public.is_principal() and (
    new.school_id is distinct from old.school_id or new.is_active is distinct from old.is_active
  ) then
    raise exception 'FORBIDDEN_COLUMN: school_id / is_active are admin-only' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger trg_profile_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- Recipients may only mark a notification as read.
create or replace function public.guard_notification_update() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null and not public.is_principal() and (
    row(new.recipient_id, new.channel, new.template, new.payload, new.status, new.sent_at, new.error)
    is distinct from row(old.recipient_id, old.channel, old.template, old.payload, old.status, old.sent_at, old.error)
  ) then
    raise exception 'FORBIDDEN_COLUMN: only read_at can be changed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger trg_notification_guard before update on public.notifications
  for each row execute function public.guard_notification_update();

-- ---------------------------------------------------------------- attendance
-- Tick register: students in p_present are present, everyone else absent,
-- except students already on approved leave for that day (kept as leave).
-- Runs as the caller, so RLS decides whether they may mark this section today.
create or replace function public.submit_register(p_section uuid, p_date date, p_present uuid[])
returns table (student_id uuid, status public.attendance_status)
language plpgsql security invoker set search_path = public as $$
#variable_conflict use_column
declare
  v_school uuid;
begin
  select s.school_id into v_school from public.sections s where s.id = p_section;
  if v_school is null then
    raise exception 'NOT_FOUND: section' using errcode = 'P0002';
  end if;
  if not (public.is_principal() or public.is_class_teacher(p_section)) then
    raise exception 'FORBIDDEN: only the class teacher or principal can mark this register' using errcode = '42501';
  end if;

  insert into public.attendance as a (school_id, student_id, section_id, date, status)
  select v_school, e.student_id, p_section, p_date,
         case when e.student_id = any (coalesce(p_present, '{}')) then 'present'::public.attendance_status
              else 'absent'::public.attendance_status end
  from public.enrollments e
  join public.students st on st.id = e.student_id and st.status = 'active'
  where e.section_id = p_section
  on conflict on constraint attendance_student_id_date_key do update
    set status = excluded.status, section_id = excluded.section_id
    where a.status <> 'leave';

  return query
    select a.student_id, a.status from public.attendance a
    where a.section_id = p_section and a.date = p_date;
end $$;

-- Counts for one student over a date range, against the school's calendar.
create or replace function public.attendance_summary(p_student uuid, p_from date, p_to date)
returns table (
  working_days int, present int, absent int, on_leave int, holidays int, weekly_offs int,
  not_marked int, attendance_pct numeric
)
language plpgsql stable security invoker set search_path = public as $$
#variable_conflict use_column
declare
  v_school uuid;
  v_settings jsonb;
  v_to date;
  v_leave_counts boolean;
begin
  select st.school_id into v_school from public.students st where st.id = p_student;  -- RLS: caller must see the student
  if v_school is null then
    raise exception 'NOT_FOUND: student' using errcode = 'P0002';
  end if;
  select s.settings into v_settings from public.schools s where s.id = v_school;
  v_to := least(p_to, public.local_today(v_school));
  v_leave_counts := coalesce((v_settings ->> 'leave_counts_against_attendance')::boolean, false);

  return query
  with days as (
    select d::date as day,
           (v_settings -> 'weekly_offs') @> to_jsonb(extract(isodow from d)::int) as is_off,
           exists (select 1 from public.holidays h where h.school_id = v_school and h.date = d::date) as is_holiday
    from generate_series(p_from, v_to, interval '1 day') d
  ),
  marked as (
    select a.date, a.status from public.attendance a
    where a.student_id = p_student and a.date between p_from and v_to
  ),
  agg as (
    select
      count(*) filter (where not d.is_off and not d.is_holiday)::int as working,
      count(*) filter (where m.status = 'present')::int as p,
      count(*) filter (where m.status = 'absent')::int as ab,
      count(*) filter (where m.status = 'leave')::int as lv,
      count(*) filter (where d.is_holiday and not d.is_off)::int as hol,
      count(*) filter (where d.is_off)::int as off,
      count(*) filter (where not d.is_off and not d.is_holiday and m.status is null)::int as nm
    from days d left join marked m on m.date = d.day
  )
  select working, p, ab, lv, hol, off, nm,
         case when (p + ab + case when v_leave_counts then lv else 0 end) = 0 then null
              else round(100.0 * p / (p + ab + case when v_leave_counts then lv else 0 end), 1) end
  from agg;
end $$;

-- Approve or reject a leave request. Approval pre-marks working days in the range as "leave".
create or replace function public.decide_leave(p_request uuid, p_approve boolean)
returns public.leave_requests
language plpgsql security definer set search_path = public as $$
declare
  r public.leave_requests;
  v_section uuid;
  v_offs jsonb;
begin
  select * into r from public.leave_requests where id = p_request for update;
  if r.id is null or r.school_id <> public.current_school_id() then
    raise exception 'NOT_FOUND: leave request' using errcode = 'P0002';
  end if;
  if not (public.is_principal() or public.is_class_teacher_of_student(r.student_id)) then
    raise exception 'FORBIDDEN: only the class teacher or principal can decide leave' using errcode = '42501';
  end if;
  if r.status <> 'pending' then
    raise exception 'ALREADY_DECIDED' using errcode = 'P0001';
  end if;

  update public.leave_requests
     set status = case when p_approve then 'approved'::public.request_status else 'rejected'::public.request_status end,
         decided_by = auth.uid(), decided_at = now()
   where id = p_request returning * into r;

  if p_approve then
    select e.section_id into v_section
      from public.enrollments e join public.academic_years y on y.id = e.academic_year_id and y.is_current
     where e.student_id = r.student_id;
    select settings -> 'weekly_offs' into v_offs from public.schools where id = r.school_id;

    insert into public.attendance as a (school_id, student_id, section_id, date, status)
    select r.school_id, r.student_id, v_section, d::date, 'leave'
    from generate_series(r.from_date, r.to_date, interval '1 day') d
    where not (v_offs @> to_jsonb(extract(isodow from d)::int))
      and not exists (select 1 from public.holidays h where h.school_id = r.school_id and h.date = d::date)
    on conflict on constraint attendance_student_id_date_key do update set status = 'leave';
  end if;
  return r;
end $$;

-- ---------------------------------------------------------------- marks
-- Publish a draft: every active student in the section must have a mark (or be marked absent).
create or replace function public.publish_assessment(p_assessment uuid)
returns public.assessments
language plpgsql security definer set search_path = public as $$
declare
  a public.assessments;
  v_missing int;
begin
  select * into a from public.assessments where id = p_assessment for update;
  if a.id is null or a.school_id <> public.current_school_id() then
    raise exception 'NOT_FOUND: assessment' using errcode = 'P0002';
  end if;
  if not public.teaches(a.section_id, a.subject_id) then
    raise exception 'FORBIDDEN: you do not teach this subject in this section' using errcode = '42501';
  end if;
  if a.status = 'published' then
    raise exception 'ALREADY_PUBLISHED' using errcode = 'P0001';
  end if;

  select count(*) into v_missing
    from public.enrollments e
    join public.students st on st.id = e.student_id and st.status = 'active'
   where e.section_id = a.section_id
     and not exists (select 1 from public.marks m where m.assessment_id = a.id and m.student_id = e.student_id);
  if v_missing > 0 then
    raise exception 'MARKS_INCOMPLETE: % student(s) have no mark', v_missing using errcode = 'P0001';
  end if;

  update public.assessments
     set status = 'published', published_at = now(), published_by = auth.uid()
   where id = a.id returning * into a;
  return a;
end $$;

-- Principal approves or rejects a change to a published mark; approval writes the audit trail.
create or replace function public.decide_mark_edit(p_request uuid, p_approve boolean)
returns public.mark_edit_requests
language plpgsql security definer set search_path = public as $$
declare
  r public.mark_edit_requests;
  m public.marks;
begin
  if not public.is_principal() then
    raise exception 'FORBIDDEN: only the principal can approve mark changes' using errcode = '42501';
  end if;
  select * into r from public.mark_edit_requests where id = p_request for update;
  if r.id is null or r.school_id <> public.current_school_id() then
    raise exception 'NOT_FOUND: edit request' using errcode = 'P0002';
  end if;
  if r.status <> 'pending' then
    raise exception 'ALREADY_DECIDED' using errcode = 'P0001';
  end if;

  if p_approve then
    select * into m from public.marks where id = r.mark_id for update;
    update public.marks set score = r.new_score, is_absent = r.new_is_absent where id = m.id;
    insert into public.marks_audit (school_id, mark_id, old_score, new_score, old_is_absent, new_is_absent,
                                    edit_request_id, changed_by)
    values (r.school_id, m.id, m.score, r.new_score, m.is_absent, r.new_is_absent, r.id, auth.uid());
  end if;

  update public.mark_edit_requests
     set status = case when p_approve then 'approved'::public.request_status else 'rejected'::public.request_status end,
         decided_by = auth.uid(), decided_at = now()
   where id = r.id returning * into r;
  return r;
end $$;

-- A student's rank in their section for one exam, over published subjects only.
-- Honours the school's rank_display setting: exact | percentile | off.
create or replace function public.student_exam_rank(p_student uuid, p_exam uuid)
returns table (display text, rank int, out_of int, percent numeric, band text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_school uuid;
  v_section uuid;
  v_mode text;
begin
  select st.school_id into v_school from public.students st where st.id = p_student;
  if v_school is null or v_school <> public.current_school_id()
     or not (public.is_parent_of(p_student) or public.is_self_student(p_student)
             or public.is_office() or public.teaches_student(p_student)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select coalesce(s.settings ->> 'rank_display', 'exact') into v_mode from public.schools s where s.id = v_school;
  if v_mode = 'off' then
    return query select 'off'::text, null::int, null::int, null::numeric, null::text;
    return;
  end if;

  select e.section_id into v_section
    from public.enrollments e join public.exams x on x.id = p_exam and x.academic_year_id = e.academic_year_id
   where e.student_id = p_student;

  return query
  with totals as (
    select m.student_id, 100.0 * sum(coalesce(m.score, 0)) / sum(a.max_marks) as pct
    from public.marks m
    join public.assessments a on a.id = m.assessment_id
    where a.exam_id = p_exam and a.section_id = v_section and a.status = 'published'
    group by m.student_id
  ),
  ranked as (
    select t.student_id, t.pct, rank() over (order by t.pct desc)::int as rk, count(*) over ()::int as n
    from totals t
  )
  select v_mode,
         case when v_mode = 'exact' then r.rk end,
         r.n,
         round(r.pct, 1),
         case when r.rk::numeric / r.n <= 0.10 then 'Top 10%'
              when r.rk::numeric / r.n <= 0.25 then 'Top 25%'
              when r.rk::numeric / r.n <= 0.50 then 'Top 50%'
              else 'Below top 50%' end
  from ranked r where r.student_id = p_student;
end $$;

-- ---------------------------------------------------------------- storage: answer-copy photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('answer-copies', 'answer-copies', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Object path: {school_id}/{assessment_id}/{student_id}.jpg
-- Teachers upload/read copies for assessments they can edit or see; parents read their child's once published.
create policy answer_copies_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'answer-copies'
    and public.assessment_editable_by_me(((storage.foldername(name))[2])::uuid)
  );
create policy answer_copies_read on storage.objects for select to authenticated
  using (
    bucket_id = 'answer-copies' and (
      public.assessment_staff_visible(((storage.foldername(name))[2])::uuid)
      or (
        public.assessment_published(((storage.foldername(name))[2])::uuid)
        and public.is_parent_of((split_part((string_to_array(name, '/'))[3], '.', 1))::uuid)
      )
    )
  );

grant execute on all functions in schema public to authenticated;
