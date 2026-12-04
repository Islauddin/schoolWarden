# SchoolWarden API

Async FastAPI + SQLAlchemy (asyncpg) for the writes that carry business rules. Apps read everything else
straight from Supabase under RLS.

## How it stays safe

Every request runs in **one transaction as the signed-in user**: the API verifies the Supabase JWT, then
`set_config('request.jwt.claims', …)` + `SET LOCAL ROLE authenticated`. So every RLS policy and database
function check applies to API calls exactly as it does to the app. Both settings are transaction-local, so a
pooled connection never carries one user's identity into the next request.

The only step taken with more rights is queuing notifications (users can't insert those): the same
transaction does `RESET ROLE` after the user's action, so an alert is queued only if the action commits,
and `created_by` still records who caused it.

Database errors map to HTTP: `42501` (forbidden / RLS) → 403, `P0002` → 404, raised rules such as
`MARKS_INCOMPLETE`, `ALREADY_DECIDED`, `ATTENDANCE_ON_WEEKLY_OFF` → 409, constraint failures → 422.

## Endpoints

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/health` | anyone | DB reachable |
| GET | `/me` | signed in | Profile, roles, class-teacher sections, subjects taught, children |
| POST | `/attendance/register` | class teacher (today) / principal | Tick register; queues absent alerts (once per child per day) |
| GET | `/students/{id}/attendance-summary?from_date&to_date` | anyone who can see the student | Working days, present, absent, leave, % |
| POST | `/leave-requests` | parent of the child | Ask for leave |
| POST | `/leave-requests/{id}/decision` | class teacher / principal | Approve or reject; notifies the parent |
| POST | `/assessments` | subject teacher | Open a draft (exam × section × subject) |
| PUT | `/assessments/{id}/marks` | subject teacher, draft only | Save marks (insert or overwrite) |
| POST | `/assessments/{id}/publish` | subject teacher | Publish + lock; refuses if a mark is missing; notifies parents |
| POST | `/mark-edit-requests` | subject teacher | Ask to change a published mark |
| POST | `/mark-edit-requests/{id}/decision` | principal | Approve (mark changes, audit row written) or reject |
| GET | `/students/{id}/rank?exam_id` | parent, student, staff | Rank as the school's `rank_display` setting allows |

Interactive docs at `/docs` when running.

Queued notifications are sent by a dispatcher (FCM, then WhatsApp/SMS); that is the next piece.

## Run locally against the Supabase dev project

```bash
cd apps/api
cp .env.example .env        # fill in the session-pooler URL and project URL
uv sync
uv run --env-file .env uvicorn app.main:app --reload
```

Use the **Session pooler** connection string (Supabase → Connect). The direct `db.<ref>.supabase.co` host is
IPv6-only, which Cloud Run and many home networks can't reach.

## Tests

The tests sign in as each seeded user (HS256 test tokens) and run the real flows against a plain Postgres
prepared by the same script CI uses:

```bash
DATABASE_URL=postgresql://postgres@localhost:5432/postgres scripts/db_test_local.sh   # from the repo root
cd apps/api && DATABASE_URL=postgresql://postgres@localhost:5432/postgres uv run pytest -q
```

They build on each other in order, so reset the database before re-running.
