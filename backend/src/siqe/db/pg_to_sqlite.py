"""Copy Flows, Forge, AI models, settings, and API keys from legacy PostgreSQL into SQLite."""

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from siqe.db.base import Base
from siqe.db.models import (
    AiModel,
    ApiKey,
    AppSetting,
    Flow,
    FlowRun,
    FlowRunItem,
    ForgeDataset,
    ForgeMetric,
    ForgeProject,
    ForgeRun,
)
from siqe.db.session import create_engine_for_url, init_sqlite_schema

MIGRATED_TABLES: tuple[tuple[type[Base], tuple[str, ...]], ...] = (
    (AppSetting, ()),
    (ApiKey, ()),
    (AiModel, ("job_id",)),
    (Flow, ()),
    (ForgeProject, ()),
    (ForgeDataset, ("job_id",)),
    (ForgeRun, ("job_id",)),
    (ForgeMetric, ()),
    (FlowRun, ("job_id",)),
    (FlowRunItem, ("asset_id",)),
)


def normalize_pg_url(url: str) -> str:
    if url.startswith("postgres://"):
        return "postgresql+asyncpg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+asyncpg://" + url[len("postgresql://") :]
    return url


async def migrate_database(source_url: str, target_url: str) -> dict[str, int]:
    """Copy durable user state from ``source_url`` (PostgreSQL) into ``target_url`` (SQLite)."""
    src_engine = create_engine_for_url(normalize_pg_url(source_url))
    dst_engine = create_engine_for_url(target_url)
    counts: dict[str, int] = {}
    try:
        if target_url.startswith("sqlite"):
            await init_sqlite_schema(dst_engine)
        src_sm = async_sessionmaker(src_engine, expire_on_commit=False)
        dst_sm = async_sessionmaker(dst_engine, expire_on_commit=False)

        async with src_sm() as src, dst_sm() as dst:
            for model, nullify in MIGRATED_TABLES:
                rows = list((await src.execute(select(model))).scalars())
                cols = [c.key for c in model.__table__.columns]
                copied = 0
                for row in rows:
                    data: dict[str, Any] = {col: getattr(row, col) for col in cols}
                    for field in nullify:
                        data[field] = None
                    await dst.merge(model(**data))
                    copied += 1
                await dst.flush()
                counts[model.__tablename__] = copied
            await dst.commit()
    finally:
        await src_engine.dispose()
        await dst_engine.dispose()
    return counts
