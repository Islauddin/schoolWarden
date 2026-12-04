# Classward

**Every ward, moving forward.** A school app for parents, teachers, principals and the school office: daily attendance with instant absent alerts, marks with a publish-and-lock workflow, performance dashboards, and fees by UPI.

> Repo: `schoolWarden` · Product name: **Classward**

## Status

| Part | Status |
| --- | --- |
| Database: schema, Row Level Security, business functions, seed data | ✅ Done, tested |
| Design: brand + key screens (parent, teacher, principal, performance) | ✅ Done (see [docs](docs/ARCHITECTURE.md#design)) |
| API (`apps/api`, async FastAPI): register, leave, marks, parent alerts queue | ✅ Done, tested ([apps/api](apps/api/README.md)) |
| Web + mobile app (`apps/web`, React PWA): parent, teacher, class teacher, principal screens | ✅ Done, checked in a browser ([apps/web](apps/web/README.md)) |
| CI | ✅ Database + API tests and web build run on every push |
| CD (Supabase, Cloud Run, Cloudflare Pages) | ⏳ Before the first demo |

## Repo layout

```
apps/
  web/                # React PWA: one codebase for phones and laptops, English + Hindi
  api/                # async FastAPI: business-rule writes, runs as the signed-in user (RLS applies)
supabase/
  migrations/         # schema, RLS policies, business functions (applied in order)
  seed.sql            # demo school, staff, parents, students (local only)
  config.toml         # Supabase CLI local config (test OTP 123456 for seeded phones)
  tests/              # access-control tests + a stand-in for Supabase on plain Postgres
scripts/
  db_test_local.sh    # applies migrations + seed + tests to any Postgres
docs/
  ARCHITECTURE.md     # components, data model, environments, phases
  FRONTEND_ROLES.md   # every screen, grouped by role
.github/workflows/    # CI
```

## Run the database tests

Needs any Postgres 15+ you can drop and recreate schemas in (they are wiped).

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres scripts/db_test_local.sh
```

## Set up a hosted Supabase project (CLI v3)

```bash
npx supabase@latest login
npx supabase@latest link --project-ref <project-ref>     # ref = the 20 letters in the dashboard URL
npx supabase@latest db push --remote --dry-run           # check "Target:" names your project, not "local stack"
npx supabase@latest db push --remote
```

CLI v3 targets the local stack by default even after `link`, so every command against the hosted project needs `--remote`.
Load `supabase/seed.sql` (dev only, never production) by pasting it into the dashboard's SQL Editor, and add the
demo phone numbers as test numbers in the dashboard's Phone provider settings.

| Environment | Project ref |
| --- | --- |
| dev | `ssezrgsbtqklomcffdld` (SchoolWarden-Dev) |
| test | not created yet |
| prod | not created yet |

## Run against a local Supabase

```bash
supabase start          # applies migrations and seed.sql
# Studio: http://localhost:54323
# Seeded logins (OTP 123456): principal 919000000001, class teacher 919000000002,
# English/Hindi teacher 919000000003, accountant 919000000004, parents 919000000011 / 919000000012
```

## Environments

| Branch | Environment |
| --- | --- |
| `dev` | dev Supabase project + dev API |
| `test` | test (school demo / UAT) |
| `main` | production |
