# Classward — Architecture

## What it does

One app connects the school office, teachers, parents and students. Three promises:

| Promise | Covers |
| --- | --- |
| **Watch** (safety) | Tick-register attendance, instant absent alerts, holiday-aware calendar, leave requests |
| **Rise** (improvement) | Marks with draft → publish → lock, principal-approved edits, rank, class-wise and school-wide performance |
| **Pay** (easy handling) | Fee dues, UPI payments, receipts, reminders (Phase 2) |

## Components

```mermaid
flowchart TB
  P[Parents · phone] --> APP
  T[Teachers · phone + laptop] --> APP
  O[Principal / office / manager · laptop] --> APP
  subgraph APP[One React codebase · Cloudflare Pages]
    A1[Android app · Capacitor]
    A2[iPhone PWA]
    A3[Laptop website]
  end
  APP -- login, reads under RLS --> SB
  APP -- writes with business rules --> API[FastAPI · Cloud Run, Mumbai]
  API --> SB
  subgraph SB[Supabase]
    PG[(Postgres + RLS)]
    AU[Auth · phone OTP]
    ST[Storage · private answer copies]
  end
  API --> RZ[Razorpay · UPI]
  API --> WA[WhatsApp Cloud API]
  API --> FCM[Firebase push]
  API --> SMS[MSG91 SMS]
  API --> AI[Gemini · Phase 3]
```

**Rule of thumb:** apps read directly from Supabase, and Row Level Security decides what each user sees. Anything with business rules (submit register, publish marks, approve edits, payments, notifications) goes through FastAPI, which runs its queries **as the signed-in user** (it sets the user's JWT claims on the transaction), so RLS still applies to API writes.

## Stack

| Layer | Choice |
| --- | --- |
| Frontend | React + TypeScript + Vite, Tailwind CSS (brand components in `apps/web/src/components`), react-i18next (English + Hindi). Charts are plain CSS bars for now; add Recharts / shadcn/ui only when a screen needs them |
| Mobile | PWA + Capacitor (Android); iPhone uses the PWA |
| API | FastAPI (async) + SQLAlchemy async, on Google Cloud Run |
| Database / auth / files | Supabase: Postgres, phone OTP, private storage |
| Notifications | Firebase Cloud Messaging (default), WhatsApp Cloud API (important alerts), MSG91 SMS (fallback) |
| Payments | Razorpay UPI (Phase 2) |
| CI/CD | GitHub Actions |

## Roles and access

Roles live in `user_roles`: `principal`, `accountant`, `teacher`, `parent`, `student`. A **class teacher** is a teacher named on `sections.class_teacher_id`. (A `manager` role is proposed; see [FRONTEND_ROLES.md](FRONTEND_ROLES.md).)

| Rule | Enforced by |
| --- | --- |
| A parent sees only their own children | RLS on `students`, `attendance`, `marks`, … via `is_parent_of()` |
| Only the class teacher marks today's register; the principal can correct any day | RLS on `attendance` + `submit_register()` |
| No attendance on Sundays or holidays | `guard_attendance_date` trigger, school `weekly_offs` setting |
| A teacher writes marks only for their own section + subject, only while draft | RLS on `marks` via `assessment_editable_by_me()` |
| Parents see marks only after publishing | RLS on `marks` via `assessment_published()` |
| Published marks change only with principal approval, with an audit row | `decide_mark_edit()` + `marks_audit` |
| Students are never hard-deleted | No delete policy on `students`; `status` = active / inactive / tc_issued |
| Users can't re-point rows they own (e.g. a parent's link to another child) | Column-guard triggers |

`supabase/tests/test_rls.sql` signs in as each seeded user and checks every rule above.

## Data model (Phase 1)

| Area | Tables |
| --- | --- |
| School setup | `schools` (settings: rank display, leave rule, weekly offs), `academic_years`, `classes`, `sections`, `subjects`, `teacher_assignments` |
| People | `profiles` (1:1 with auth users), `user_roles`, `students`, `enrollments`, `parent_student` (with DPDP consent) |
| Attendance | `holidays`, `attendance`, `leave_requests` |
| Marks | `exams`, `assessments` (exam × section × subject, draft/published), `marks`, `mark_edit_requests`, `marks_audit` |
| Notifications | `device_tokens`, `notifications` |

Every table has `created_at`, `created_by`, `updated_at`, `updated_by`, and every school-owned row has `school_id`, so one deployment serves many schools.

### Database functions

| Function | What it does |
| --- | --- |
| `submit_register(section, date, present_ids[])` | Tick register: ticked = present, blank = absent, approved leave kept |
| `attendance_summary(student, from, to)` | Working days, present, absent, leave, holidays, %, honouring school settings |
| `decide_leave(request, approve)` | Class teacher/principal decision; approval pre-marks working days as leave |
| `publish_assessment(assessment)` | Refuses if any active student has no mark; then locks |
| `decide_mark_edit(request, approve)` | Principal only; updates the mark and writes `marks_audit` |
| `student_exam_rank(student, exam)` | Rank in section over published marks; exact / percentile band / off per school setting |

## Environments

| Branch | Supabase project | API | Web |
| --- | --- | --- | --- |
| `dev` | classward-dev | Cloud Run `api-dev` | Pages preview |
| `test` | classward-test (school demo / UAT) | `api-test` | Pages preview |
| `main` | classward-prod | `api` | Pages production |

Secrets live in GitHub Actions environments, never in the repo.

## Phases

- **Phase 0, foundation:** ✅ repo, ✅ DB schema + RLS + tests, ✅ CI, ✅ API (register, leave, marks, alerts queue — see [apps/api/README.md](../apps/api/README.md)); ✅ web app for parent, teacher, class teacher, principal (see [apps/web/README.md](../apps/web/README.md)); ⏳ notification dispatcher, deploy pipeline, Android wrapper (Capacitor)
- **Phase 1, core MVP:** school setup, students + parents (CSV import, consent), attendance + absent alerts, marks entry/publish/lock, parent dashboard, principal dashboard + performance
- **Phase 2, daily ops:** fees + UPI + receipts, homework, notices, WhatsApp alerts
- **Phase 3, smart school:** timetable, PTM, AI report-card remarks, marks read from copy photos, weekly digest, plain-language questions

## Design

- Brand + screens canvas (Claude design): <https://claude.ai/artifact/LNT6n9bcek39jS1WF5zsg4>
- Product & system plan: <https://claude.ai/artifact/G2ZaXPJiuk7wjwHkoQYxdQ>
- Tech stack & bid estimate: <https://claude.ai/artifact/SXqbiNV5noQKWmYNdQ9dEH>

These links are private to the owner until shared.
