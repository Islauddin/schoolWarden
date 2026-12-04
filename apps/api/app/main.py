from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app import config
from app.db import engine
from app.routers import attendance, leave, marks, me

app = FastAPI(title="SchoolWarden API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
)
for r in (me, attendance, leave, marks):
    app.include_router(r.router)

# Postgres error code → HTTP status. The database functions raise these on purpose
# (FORBIDDEN, NOT_FOUND, ALREADY_DECIDED, MARKS_INCOMPLETE, ...); RLS violations are 42501 too.
_STATUS = {
    "42501": 403,  # insufficient privilege / row-level security
    "P0002": 404,  # no data found
    "P0001": 409,  # raised business rule
    "23505": 409,  # unique violation
    "23503": 422,  # foreign key
    "23514": 422,  # check constraint
    "23502": 422,  # not null
    "22P02": 422,  # invalid text representation
}


@app.exception_handler(DBAPIError)
async def db_error(request: Request, exc: DBAPIError) -> JSONResponse:
    code = getattr(exc.orig, "sqlstate", None) or getattr(exc.orig, "pgcode", None)
    status = _STATUS.get(code)
    if status is None:
        raise exc
    message = getattr(exc.orig.__cause__, "message", None) or str(exc.orig)  # asyncpg's own message
    return JSONResponse({"detail": message, "code": code}, status_code=status)


@app.get("/health", tags=["ops"])
async def health() -> dict:
    async with engine.connect() as conn:
        await conn.execute(text("select 1"))
    return {"status": "ok"}
