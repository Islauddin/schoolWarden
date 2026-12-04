import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine
from sqlalchemy.pool import NullPool

from app import config
from app.auth import CurrentUser

engine = create_async_engine(
    config.DATABASE_URL,
    pool_pre_ping=True,
    **({"poolclass": NullPool} if config.DB_NULL_POOL else {"pool_size": 5, "max_overflow": 5}),
)


@asynccontextmanager
async def user_tx(claims: dict) -> AsyncIterator[AsyncConnection]:
    """One transaction that runs as the signed-in user, so every RLS policy applies.

    Both settings are transaction-local, so a pooled connection never leaks one user's identity to the next.
    Call `await as_system(conn)` inside the same transaction for the few writes users may not make
    themselves (queuing notifications); `auth.uid()` still records who caused them.
    """
    async with engine.begin() as conn:
        await conn.execute(
            text("select set_config('request.jwt.claims', :c, true)"), {"c": json.dumps(claims)}
        )
        await conn.execute(text("set local role authenticated"))
        yield conn


async def as_system(conn: AsyncConnection) -> None:
    await conn.execute(text("reset role"))


async def _conn(user: CurrentUser) -> AsyncIterator[AsyncConnection]:
    async with user_tx(user.claims) as conn:
        yield conn


Conn = Annotated[AsyncConnection, Depends(_conn, scope="function")]  # commit before the response goes out
