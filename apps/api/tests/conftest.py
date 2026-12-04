"""API tests run against a plain Postgres prepared by scripts/db_test_local.sh (stub + migrations + seed).

DATABASE_URL=postgresql://postgres@localhost:5432/postgres scripts/db_test_local.sh
cd api && DATABASE_URL=postgresql://postgres@localhost:5432/postgres uv run pytest
"""

import os
import time

import jwt
import pytest

SECRET = "test-secret-at-least-32-bytes-long!!"
os.environ["DATABASE_URL"] = os.environ["DATABASE_URL"].replace("postgresql://", "postgresql+asyncpg://", 1)
os.environ["SUPABASE_JWT_SECRET"] = SECRET
os.environ["DB_NULL_POOL"] = "1"

import httpx

from app.main import app

PRINCIPAL = "10000000-0000-0000-0000-000000000001"
CLASS_TEACHER = "10000000-0000-0000-0000-000000000002"  # 7A class teacher; Maths + Science
ENGLISH_TEACHER = "10000000-0000-0000-0000-000000000003"  # English + Hindi
ACCOUNTANT = "10000000-0000-0000-0000-000000000004"
PARENT_AARAV = "10000000-0000-0000-0000-000000000011"
PARENT_DIYA_KABIR = "10000000-0000-0000-0000-000000000012"

SECTION_7A = "00000000-0000-0000-0000-000000000301"
ENGLISH = "00000000-0000-0000-0000-000000000203"
MATHS = "00000000-0000-0000-0000-000000000201"
UNIT_TEST_1 = "00000000-0000-0000-0000-000000000401"
AARAV, DIYA, KABIR, MEERA, ROHAN = (f"20000000-0000-0000-0000-00000000000{i}" for i in range(1, 6))


def token(user_id: str) -> str:
    return jwt.encode(
        {"sub": user_id, "aud": "authenticated", "role": "authenticated", "exp": int(time.time()) + 600},
        SECRET,
        algorithm="HS256",
    )


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def api():
    """api(user_id) → a client signed in as that user (one client per user, so they don't share headers)."""
    clients: dict[str, httpx.AsyncClient] = {}

    def as_user(user_id: str) -> httpx.AsyncClient:
        if user_id not in clients:
            clients[user_id] = httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app),
                base_url="http://test",
                headers={"Authorization": f"Bearer {token(user_id)}"},
            )
        return clients[user_id]

    yield as_user
    for c in clients.values():
        await c.aclose()
