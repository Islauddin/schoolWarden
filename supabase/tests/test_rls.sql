-- Access-control tests: each block signs in as one seeded user and asserts what they can and cannot do.
-- Runs on plain Postgres (with tests/stub_supabase.sql) in CI. Any failed assert aborts the run.
\set ON_ERROR_STOP on

\set principal   '10000000-0000-0000-0000-000000000001'
\set teacher_mat '10000000-0000-0000-0000-000000000002'
\set teacher_eng '10000000-0000-0000-0000-000000000003'
\set parent_a    '10000000-0000-0000-0000-000000000011'
\set parent_dk   '10000000-0000-0000-0000-000000000012'

-- Expect a statement to fail; re-raise if it unexpectedly succeeds.
create or replace function public._expect_error(p_sql text, p_label text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'blocked as expected [%]: %', p_label, sqlerrm;
    return;
  end;
  raise exception 'TEST FAILED (should have been blocked): %', p_label;
end $$;
grant execute on function public._expect_error(text, text) to authenticated;

-- Fixed working day for tests (a Wednesday, not a holiday).
\set test_day '2026-11-25'

-- 1. Parents only see their own children --------------------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'parent_a')::text, true);
do $$ begin
  assert (select count(*) from public.students) = 1, 'parent A should see exactly 1 student';
  assert (select full_name from public.students) = 'Aarav Sharma', 'parent A should see Aarav';
  assert (select count(*) from public.profiles) = 1, 'parent A should see only their own profile';
end $$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'parent_dk')::text, true);
do $$ begin
  assert (select count(*) from public.students) = 2, 'parent DK should see 2 students';
end $$;
-- Cannot re-point their link row at another child
select public._expect_error(
  $q$update public.parent_student set student_id = '20000000-0000-0000-0000-000000000001'
     where parent_id = '10000000-0000-0000-0000-000000000012'$q$, 'parent re-points link to another child');
-- Cannot request leave for someone else's child
select public._expect_error(
  $q$insert into public.leave_requests (school_id, student_id, from_date, to_date, reason)
     values ('00000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '2026-11-25', '2026-11-25', 'x')$q$,
  'parent requests leave for another child');
rollback;

-- 2. Attendance --------------------------------------------------------------------
-- Class teacher can't mark a past day; principal can.
begin;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'teacher_mat')::text, true);
select public._expect_error(
  $q$select * from public.submit_register('00000000-0000-0000-0000-000000000301', '2026-11-25',
       array['20000000-0000-0000-0000-000000000001']::uuid[])$q$, 'class teacher marks a past day');
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'teacher_eng')::text, true);
select public._expect_error(
  $q$select * from public.submit_register('00000000-0000-0000-0000-000000000301', public.local_today('00000000-0000-0000-0000-000000000001'), '{}')$q$,
  'subject teacher (not class teacher) marks the register');
rollback;

-- Principal marks the test day: 4 ticked present, Diya left blank -> absent.
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'principal')::text, false);
do $$
declare v_absent int;
begin
  select count(*) filter (where status = 'absent') into v_absent
  from public.submit_register('00000000-0000-0000-0000-000000000301', '2026-11-25',
    array['20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003',
          '20000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000005']::uuid[]);
  assert v_absent = 1, 'exactly one student (Diya) should be absent';
end $$;
-- No attendance on a holiday or a Sunday
select public._expect_error(
  $q$select * from public.submit_register('00000000-0000-0000-0000-000000000301', '2026-10-02', '{}')$q$, 'attendance on a holiday');
select public._expect_error(
  $q$select * from public.submit_register('00000000-0000-0000-0000-000000000301', '2026-11-29', '{}')$q$, 'attendance on a Sunday');
reset role;

-- Parent DK sees Diya absent; summary for that week counts it.
begin;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'parent_dk')::text, true);
do $$
declare s record;
begin
  assert (select status from public.attendance where student_id = '20000000-0000-0000-0000-000000000002'
          and date = '2026-11-25') = 'absent', 'Diya should be absent on test day';
  select * into s from public.attendance_summary('20000000-0000-0000-0000-000000000002', '2026-11-23', '2026-11-29');
  assert s.working_days = 6 and s.weekly_offs = 1 and s.absent = 1 and s.not_marked = 5,
    format('unexpected summary %s', row_to_json(s));
  assert s.attendance_pct = 0, 'one absent, nothing present -> 0%';
end $$;
rollback;

-- Leave: parent applies, class teacher approves, day becomes "leave" and survives a re-submitted register.
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'parent_a')::text, false);
insert into public.leave_requests (id, school_id, student_id, from_date, to_date, reason)
values ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
        '20000000-0000-0000-0000-000000000001', '2026-11-26', '2026-11-27', 'Family function');
select set_config('request.jwt.claims', json_build_object('sub', :'teacher_mat')::text, false);
select status from public.decide_leave('30000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', json_build_object('sub', :'principal')::text, false);
select count(*) from public.submit_register('00000000-0000-0000-0000-000000000301', '2026-11-26', '{}');
do $$ begin
  assert (select status from public.attendance where student_id = '20000000-0000-0000-0000-000000000001'
          and date = '2026-11-26') = 'leave', 'approved leave must survive the register';
end $$;
reset role;

-- 3. Marks ----------------------------------------------------------------------------
-- Maths teacher creates a draft and enters marks for 4 of 5 students.
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'teacher_mat')::text, false);
insert into public.assessments (id, school_id, exam_id, section_id, subject_id, max_marks)
values ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-000000000401', '00000000-0000-0000-0000-000000000301',
        '00000000-0000-0000-0000-000000000201', 50);
insert into public.marks (school_id, assessment_id, student_id, score) values
  ('00000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 42),
  ('00000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 38),
  ('00000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003', 45),
  ('00000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004', 30);
select public._expect_error(
  $q$insert into public.marks (school_id, assessment_id, student_id, score) values
     ('00000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000005', 55)$q$,
  'score above max marks');
select public._expect_error($q$select public.publish_assessment('40000000-0000-0000-0000-000000000001')$q$,
  'publish with a missing mark');

-- English teacher can't touch Maths marks.
select set_config('request.jwt.claims', json_build_object('sub', :'teacher_eng')::text, false);
select public._expect_error(
  $q$insert into public.marks (school_id, assessment_id, student_id, score) values
     ('00000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000005', 20)$q$,
  'English teacher inserts a Maths mark');
do $$ begin
  update public.marks set score = 0 where assessment_id = '40000000-0000-0000-0000-000000000001';
  assert not found, 'English teacher must not be able to update Maths marks';
end $$;

-- Parent can't see the draft.
select set_config('request.jwt.claims', json_build_object('sub', :'parent_a')::text, false);
do $$ begin
  assert (select count(*) from public.marks) = 0, 'parent must not see draft marks';
end $$;

-- Maths teacher completes and publishes; the mark is then locked.
select set_config('request.jwt.claims', json_build_object('sub', :'teacher_mat')::text, false);
insert into public.marks (school_id, assessment_id, student_id, is_absent) values
  ('00000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000005', true);
select status from public.publish_assessment('40000000-0000-0000-0000-000000000001');
do $$ begin
  update public.marks set score = 50 where student_id = '20000000-0000-0000-0000-000000000001';
  assert not found, 'published marks must be locked for the teacher';
end $$;
insert into public.mark_edit_requests (id, school_id, mark_id, new_score, reason)
select '50000000-0000-0000-0000-000000000001', school_id, id, 44, 'Totalling error on page 2'
from public.marks where student_id = '20000000-0000-0000-0000-000000000001';
select public._expect_error($q$select public.decide_mark_edit('50000000-0000-0000-0000-000000000001', true)$q$,
  'teacher approves their own edit request');

-- Parent now sees the published mark and the rank.
select set_config('request.jwt.claims', json_build_object('sub', :'parent_a')::text, false);
do $$
declare r record;
begin
  assert (select score from public.marks) = 42, 'parent sees published mark 42';
  select * into r from public.student_exam_rank('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000401');
  assert r.rank = 2 and r.out_of = 5 and r.percent = 84.0, format('unexpected rank %s', row_to_json(r));
end $$;
select public._expect_error(
  $q$select * from public.student_exam_rank('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000401')$q$,
  'parent asks for another child''s rank');

-- Principal approves the edit: mark changes and the audit row is written.
select set_config('request.jwt.claims', json_build_object('sub', :'principal')::text, false);
select status from public.decide_mark_edit('50000000-0000-0000-0000-000000000001', true);
do $$ begin
  assert (select score from public.marks where student_id = '20000000-0000-0000-0000-000000000001') = 44, 'mark updated to 44';
  assert (select count(*) from public.marks_audit) = 1, 'one audit row';
  assert (select old_score from public.marks_audit) = 42, 'audit keeps old score';
end $$;
reset role;

drop function public._expect_error(text, text);
\echo 'RLS tests passed'
