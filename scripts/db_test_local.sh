#!/usr/bin/env bash
# Apply the Supabase stand-in, every migration, the seed and the RLS tests to a plain Postgres.
# Usage: DATABASE_URL=postgresql://postgres@localhost:5432/postgres scripts/db_test_local.sh
set -euo pipefail
cd "$(dirname "$0")/../supabase"
DB="${DATABASE_URL:?set DATABASE_URL}"
psql "$DB" -v ON_ERROR_STOP=1 -q -c "drop schema if exists public cascade; create schema public; drop schema if exists auth cascade; drop schema if exists storage cascade;"
psql "$DB" -v ON_ERROR_STOP=1 -q -f tests/stub_supabase.sql
for f in migrations/*.sql; do echo "applying $f"; psql "$DB" -v ON_ERROR_STOP=1 -q -f "$f"; done
psql "$DB" -v ON_ERROR_STOP=1 -q -f seed.sql
for f in tests/test_*.sql; do echo "testing $f"; psql "$DB" -v ON_ERROR_STOP=1 -q -f "$f"; done
echo "database OK"
