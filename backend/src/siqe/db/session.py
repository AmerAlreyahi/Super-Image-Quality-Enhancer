"""Async database engine and sessions.

The API gets a session per request through ``get_session``. Workers and activities use
``session_scope()``, which commits on success and rolls back on error. Supports both
PostgreSQL (legacy) and SQLite WAL (Option D).
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from sqlalchemy import event
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import Session

from siqe.core.config import get_settings
from siqe.db.base import Base

_engine: AsyncEngine | None = None
_sessionmaker: async_sessionmaker[AsyncSession] | None = None


def is_sqlite_url(url: str) -> bool:
    return url.startswith("sqlite")


def create_engine_for_url(url: str) -> AsyncEngine:
    """Create an AsyncEngine configured for PostgreSQL or SQLite WAL."""
    if is_sqlite_url(url):
        parsed = make_url(url)
        if parsed.database and parsed.database != ":memory:":
            Path(parsed.database).parent.mkdir(parents=True, exist_ok=True)
        engine = create_async_engine(url, connect_args={"timeout": 30})

        @event.listens_for(engine.sync_engine, "connect")
        def _set_sqlite_pragmas(dbapi_conn: Any, _connection_record: Any) -> None:
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA synchronous=NORMAL")
            cursor.execute("PRAGMA busy_timeout=5000")
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA cache_size=-32000")
            cursor.execute("PRAGMA temp_store=MEMORY")
            cursor.execute("PRAGMA mmap_size=268435456")
            cursor.close()

        return engine

    return create_async_engine(
        url,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=10,
        pool_recycle=1800,
    )


@event.listens_for(Session, "after_commit")
def _on_after_commit(session: Session) -> None:
    pending = session.info.pop("_pending_events", None)
    if pending:
        from siqe.events.bus import get_local_hub

        hub = get_local_hub()
        if hub is not None:
            for item in pending:
                hub.dispatch(item)
    callbacks = session.info.pop("_after_commit", None)
    if callbacks:
        for cb in callbacks:
            cb()


@event.listens_for(Session, "after_rollback")
def _on_after_rollback(session: Session) -> None:
    session.info.pop("_pending_events", None)
    session.info.pop("_after_commit", None)


async def init_sqlite_schema(engine: AsyncEngine) -> None:
    """Create all ORM tables on a SQLite database if they do not exist yet."""
    import sqlalchemy as sa

    import siqe.db.models  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        rows = (await conn.execute(sa.text("PRAGMA table_info(api_keys)"))).fetchall()
        cols = {row[1] for row in rows}
        if cols and "webhook_url" not in cols:
            await conn.execute(sa.text("ALTER TABLE api_keys ADD COLUMN webhook_url VARCHAR(500)"))


def get_engine() -> AsyncEngine:
    global _engine, _sessionmaker
    if _engine is None:
        _engine = create_engine_for_url(get_settings().resolved_database_url)
        _sessionmaker = async_sessionmaker(_engine, expire_on_commit=False)
    return _engine


def set_session_engine(engine: AsyncEngine) -> None:
    """Override the module-level engine and sessionmaker (useful for tests and single-process startup)."""
    global _engine, _sessionmaker
    _engine = engine
    _sessionmaker = async_sessionmaker(engine, expire_on_commit=False)


def get_sessionmaker() -> async_sessionmaker[AsyncSession]:
    get_engine()
    assert _sessionmaker is not None
    return _sessionmaker


async def dispose_engine() -> None:
    global _engine, _sessionmaker
    if _engine is not None:
        await _engine.dispose()
    _engine = None
    _sessionmaker = None


@asynccontextmanager
async def session_scope() -> AsyncIterator[AsyncSession]:
    async with get_sessionmaker()() as session:
        try:
            yield session
            await session.commit()
        except BaseException:
            await session.rollback()
            raise


async def get_session() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency."""
    async with session_scope() as session:
        yield session
