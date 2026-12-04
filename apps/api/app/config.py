import os

# Postgres URL for SQLAlchemy, e.g. postgresql+asyncpg://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
DATABASE_URL = os.environ["DATABASE_URL"]
# https://<ref>.supabase.co — used to fetch the project's JWT signing keys (JWKS).
SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
# Only for projects still on the legacy shared secret (HS256), and for tests.
SUPABASE_JWT_SECRET = os.environ.get("SUPABASE_JWT_SECRET")
# Comma-separated origins allowed to call the API from a browser.
CORS_ORIGINS = [o for o in os.environ.get("CORS_ORIGINS", "").split(",") if o]
# Tests open a fresh connection per request (each test has its own event loop).
DB_NULL_POOL = os.environ.get("DB_NULL_POOL") == "1"
