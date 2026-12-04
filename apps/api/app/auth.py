import asyncio
from functools import cache
from typing import Annotated
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from app import config


class User(BaseModel):
    id: UUID
    claims: dict


@cache
def _jwks() -> jwt.PyJWKClient:
    return jwt.PyJWKClient(f"{config.SUPABASE_URL}/auth/v1/.well-known/jwks.json", cache_keys=True)


async def _decode(token: str) -> dict:
    alg = jwt.get_unverified_header(token).get("alg")
    if alg == "HS256":
        if not config.SUPABASE_JWT_SECRET:
            raise jwt.InvalidTokenError("HS256 token but no SUPABASE_JWT_SECRET configured")
        key = config.SUPABASE_JWT_SECRET
    else:
        # Network fetch on first use, then cached; keep it off the event loop.
        key = (await asyncio.to_thread(_jwks().get_signing_key_from_jwt, token)).key
    return jwt.decode(token, key, algorithms=[alg], audience="authenticated")


async def current_user(
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))],
) -> User:
    if creds is None:
        raise HTTPException(401, "Sign in required")
    try:
        claims = await _decode(creds.credentials)
    except jwt.PyJWTError as e:
        raise HTTPException(401, f"Invalid token: {e}") from None
    return User(id=claims["sub"], claims=claims)


CurrentUser = Annotated[User, Depends(current_user)]
