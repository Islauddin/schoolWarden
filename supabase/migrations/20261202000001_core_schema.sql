-- Phase 1 core schema: schools, people, classes, attendance, marks, leave, notifications.
-- Conventions (same as DukaanDor): uuid keys, every table has created_at/created_by/updated_at/updated_by,
-- every school-owned row carries school_id so one deployment serves many schools.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- enums
create type public.app_role as enum ('principal', 'accountant', 'teacher', 'parent', 'student');
create type public.student_status as enum ('active', 'inactive', 'tc_issued');
create type public.attendance_status as enum ('present', 'absent', 'leave');
create type public.holiday_type as enum ('government', 'school', 'closure');
create type public.request_status as enum ('pending', 'approved', 'rejected');
create type public.assessment_status as enum ('draft', 'published');
create type public.notification_channel as enum ('push', 'whatsapp', 'sms');
create type public.notification_status as enum ('queued', 'sent', 'failed', 'skipped');

-- ---------------------------------------------------------------- audit trigger
create or replace function public.set_updated_audit() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

-- Adds the four audit columns and the update trigger to a table.
create or replace procedure public.add_audit(p_table regclass)
language plpgsql as $$
begin
  execute format('alter table %s
    add column created_at timestamptz not null default now(),
    add column created_by uuid default auth.uid(),
    add column updated_at timestamptz not null default now(),
    add column updated_by uuid default auth.uid()', p_table);
  execute format('create trigger trg_%s_audit before update on %s
    for each row execute function public.set_updated_audit()',
    replace(p_table::text, '.', '_'), p_table);
end $$;

-- ---------------------------------------------------------------- school setup
create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  timezone text not null default 'Asia/Kolkata',
  -- rank_display: exact | percentile | off
  -- weekly_offs: ISO day-of-week numbers that are never working days (7 = Sunday)
  settings jsonb not null default jsonb_build_object(
    'rank_display', 'exact',
    'leave_counts_against_attendance', false,
    'chronic_absence_days', 3,
    'performance_drop_pct', 15,
    'weekly_offs', jsonb_build_array(7)
  )
);
call public.add_audit('public.schools');

create table public.academic_years (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  name text not null,                     -- e.g. 2026-27
  starts_on date not null,
  ends_on date not null,
  is_current boolean not null default false,
  unique (school_id, name),
  check (ends_on > starts_on)
);
call public.add_audit('public.academic_years');
create unique index one_current_year_per_school on public.academic_years (school_id) where is_current;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  school_id uuid not null references public.schools (id),
  full_name text not null,
  phone text,
  preferred_language text not null default 'en' check (preferred_language in ('en', 'hi')),
  notify_present boolean not null default false,   -- parents opt in to "present" alerts
  is_active boolean not null default true
);
call public.add_audit('public.profiles');
create index on public.profiles (school_id);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  school_id uuid not null references public.schools (id),
  role public.app_role not null,
  unique (user_id, role)
);
call public.add_audit('public.user_roles');

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  name text not null,                      -- e.g. 7
  sort_order int not null default 0,
  unique (school_id, name)
);
call public.add_audit('public.classes');

create table public.sections (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  class_id uuid not null references public.classes (id),
  academic_year_id uuid not null references public.academic_years (id),
  name text not null,                      -- e.g. A
  class_teacher_id uuid references public.profiles (id),
  unique (class_id, academic_year_id, name)
);
call public.add_audit('public.sections');

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  name text not null,
  code text,
  unique (school_id, name)
);
call public.add_audit('public.subjects');

create table public.teacher_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  teacher_id uuid not null references public.profiles (id),
  section_id uuid not null references public.sections (id),
  subject_id uuid not null references public.subjects (id),
  unique (teacher_id, section_id, subject_id)
);
call public.add_audit('public.teacher_assignments');
create index on public.teacher_assignments (section_id, subject_id);

-- ---------------------------------------------------------------- students & parents
create table public.students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  admission_no text not null,
  full_name text not null,
  date_of_birth date,
  gender text check (gender in ('male', 'female', 'other')),
  status public.student_status not null default 'active',   -- never hard-delete a student
  user_id uuid references public.profiles (id),             -- set when the student gets a login
  unique (school_id, admission_no)
);
call public.add_audit('public.students');

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  student_id uuid not null references public.students (id),
  section_id uuid not null references public.sections (id),
  academic_year_id uuid not null references public.academic_years (id),
  roll_no int,
  unique (student_id, academic_year_id)
);
call public.add_audit('public.enrollments');
create index on public.enrollments (section_id);

create table public.parent_student (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  parent_id uuid not null references public.profiles (id),
  student_id uuid not null references public.students (id),
  relation text not null default 'parent',
  is_primary boolean not null default true,
  -- DPDP Act: verifiable parental consent before the child's data is processed
  consent_given_at timestamptz,
  consent_version text,
  unique (parent_id, student_id)
);
call public.add_audit('public.parent_student');
create index on public.parent_student (student_id);

-- ---------------------------------------------------------------- calendar & attendance
create table public.holidays (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  date date not null,
  name text not null,
  type public.holiday_type not null default 'government',
  unique (school_id, date)
);
call public.add_audit('public.holidays');

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  student_id uuid not null references public.students (id),
  section_id uuid not null references public.sections (id),
  date date not null,
  status public.attendance_status not null,
  unique (student_id, date)
);
call public.add_audit('public.attendance');
create index on public.attendance (section_id, date);

create table public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  student_id uuid not null references public.students (id),
  from_date date not null,
  to_date date not null,
  reason text not null,
  status public.request_status not null default 'pending',
  requested_by uuid not null default auth.uid() references public.profiles (id),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  check (to_date >= from_date)
);
call public.add_audit('public.leave_requests');
create index on public.leave_requests (student_id, status);

-- ---------------------------------------------------------------- exams & marks
create table public.exams (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  academic_year_id uuid not null references public.academic_years (id),
  name text not null,                      -- e.g. Unit Test 1
  starts_on date,
  unique (academic_year_id, name)
);
call public.add_audit('public.exams');

-- One assessment = one exam, for one section, in one subject. Publishing happens at this level.
create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  exam_id uuid not null references public.exams (id),
  section_id uuid not null references public.sections (id),
  subject_id uuid not null references public.subjects (id),
  max_marks numeric(6, 2) not null check (max_marks > 0),
  status public.assessment_status not null default 'draft',
  published_at timestamptz,
  published_by uuid references public.profiles (id),
  unique (exam_id, section_id, subject_id)
);
call public.add_audit('public.assessments');

create table public.marks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  assessment_id uuid not null references public.assessments (id),
  student_id uuid not null references public.students (id),
  score numeric(6, 2) check (score >= 0),
  is_absent boolean not null default false,
  copy_photo_path text,                    -- path in the private "answer-copies" bucket
  remarks text,
  unique (assessment_id, student_id),
  check (is_absent or score is not null)
);
call public.add_audit('public.marks');

create table public.mark_edit_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  mark_id uuid not null references public.marks (id),
  requested_by uuid not null default auth.uid() references public.profiles (id),
  new_score numeric(6, 2),
  new_is_absent boolean not null default false,
  reason text not null,
  status public.request_status not null default 'pending',
  decided_by uuid references public.profiles (id),
  decided_at timestamptz
);
call public.add_audit('public.mark_edit_requests');

create table public.marks_audit (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  mark_id uuid not null references public.marks (id),
  old_score numeric(6, 2),
  new_score numeric(6, 2),
  old_is_absent boolean,
  new_is_absent boolean,
  edit_request_id uuid references public.mark_edit_requests (id),
  changed_by uuid not null,
  changed_at timestamptz not null default now()
);
call public.add_audit('public.marks_audit');

-- ---------------------------------------------------------------- notifications
create table public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  token text not null unique,
  platform text not null check (platform in ('android', 'ios', 'web'))
);
call public.add_audit('public.device_tokens');

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  recipient_id uuid not null references public.profiles (id),
  channel public.notification_channel not null,
  template text not null,                  -- e.g. absent_alert, result_published
  payload jsonb not null default '{}'::jsonb,
  status public.notification_status not null default 'queued',
  sent_at timestamptz,
  error text,
  read_at timestamptz
);
call public.add_audit('public.notifications');
create index on public.notifications (recipient_id, created_at desc);
create index on public.notifications (status) where status = 'queued';

-- ---------------------------------------------------------------- data guards
-- Attendance can't be marked on a holiday or a weekly off.
create or replace function public.guard_attendance_date() returns trigger
language plpgsql as $$
declare
  v_offs jsonb;
begin
  select settings -> 'weekly_offs' into v_offs from public.schools where id = new.school_id;
  if v_offs @> to_jsonb(extract(isodow from new.date)::int) then
    raise exception 'ATTENDANCE_ON_WEEKLY_OFF: % is a weekly off', new.date using errcode = 'P0001';
  end if;
  if exists (select 1 from public.holidays h where h.school_id = new.school_id and h.date = new.date) then
    raise exception 'ATTENDANCE_ON_HOLIDAY: % is a holiday', new.date using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_attendance_date before insert or update on public.attendance
  for each row execute function public.guard_attendance_date();

-- A score can't be above the assessment's maximum.
create or replace function public.guard_mark_score() returns trigger
language plpgsql as $$
declare
  v_max numeric;
begin
  select max_marks into v_max from public.assessments where id = new.assessment_id;
  if new.score is not null and new.score > v_max then
    raise exception 'SCORE_ABOVE_MAX: % > %', new.score, v_max using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_marks_score before insert or update on public.marks
  for each row execute function public.guard_mark_score();
