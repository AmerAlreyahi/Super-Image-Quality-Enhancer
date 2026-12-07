"""Thin job service layer used by /api/v1 routes."""

import asyncio
import dataclasses
import hashlib
import json
import shutil
import uuid
from datetime import timedelta
from pathlib import Path
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from siqe.core.config import Settings
from siqe.core.errors import AppError
from siqe.db.base import utcnow
from siqe.db.models import Job, JobState, V1Idempotency
from siqe.jobs.records import get_job
from siqe.jobs.scheduler import JobScheduler
from siqe.storage.v1 import v1_output_dir


def request_digest(payload: dict[str, Any]) -> str:
    """Deterministic SHA-256 of a JSON request body for Idempotency-Key comparison."""
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(canonical.encode()).hexdigest()


async def count_active_jobs_for_key(session: AsyncSession, key_id: uuid.UUID | None) -> int:
    stmt = select(func.count(Job.id)).where(Job.state.in_((JobState.queued, JobState.running)))
    if key_id is not None:
        stmt = stmt.where(Job.key_id == key_id)
    else:
        stmt = stmt.where(Job.key_id.is_(None), Job.kind.startswith("v1."))
    return int((await session.execute(stmt)).scalar_one())


async def check_idempotency(
    session: AsyncSession, idem_key: str, key_id: uuid.UUID | None, req_hash: str
) -> Job | None:
    row = (
        await session.execute(select(V1Idempotency).where(V1Idempotency.key == idem_key))
    ).scalar_one_or_none()
    if row is None:
        return None
    if row.expires_at < utcnow():
        await session.delete(row)
        await session.flush()
        return None
    if row.key_id != key_id or row.request_hash != req_hash:
        raise AppError(
            "idempotency.mismatch",
            "That Idempotency-Key was already used with a different request.",
            status=409,
            title="Idempotency key conflict",
            fix="Generate a new Idempotency-Key for a changed request.",
        )
    return await get_job(session, row.job_id)


async def create_v1_ai_job(
    session: AsyncSession,
    scheduler: JobScheduler,
    settings: Settings,
    *,
    title: str,
    params: dict[str, Any],
    request: Any,
    priority: str,
    client_ref: str | None,
    key_id: uuid.UUID | None,
    idem_key: str | None = None,
    req_hash: str | None = None,
) -> Job:
    active = await count_active_jobs_for_key(session, key_id)
    if active >= settings.max_active_jobs_per_key:
        raise AppError(
            "limits.too_many_jobs",
            f"Too many active jobs ({active}); the limit is {settings.max_active_jobs_per_key}.",
            status=429,
            title="Too many active jobs",
            fix="Wait for a running job to finish or cancel one before starting another.",
            retryable=True,
        )

    req_dict = (
        dataclasses.asdict(request)
        if dataclasses.is_dataclass(request) and not isinstance(request, type)
        else dict(request)
    )
    queue = "cpu" if (req_dict.get("on_cpu") or settings.fake_models) else "gpu"
    merged_params = {**params, "request": req_dict}
    job = await scheduler.enqueue(
        session,
        kind="v1.ai",
        title=title[:200],
        params=merged_params,
        priority=priority,
        queue=queue,
        client_ref=client_ref,
        key_id=key_id,
    )
    if idem_key is not None and req_hash is not None:
        session.add(
            V1Idempotency(
                key=idem_key,
                key_id=key_id,
                request_hash=req_hash,
                job_id=job.id,
                expires_at=utcnow() + timedelta(hours=24),
            )
        )
    return job


async def list_v1_jobs(
    session: AsyncSession,
    *,
    key_id: uuid.UUID | None,
    client_ref: str | None = None,
    state: JobState | None = None,
    limit: int = 50,
) -> list[Job]:
    stmt = select(Job).where(Job.kind.startswith("v1.")).order_by(Job.created_at.desc())
    if key_id is not None:
        stmt = stmt.where(Job.key_id == key_id)
    if client_ref is not None:
        stmt = stmt.where(Job.client_ref == client_ref)
    if state is not None:
        stmt = stmt.where(Job.state == state)
    stmt = stmt.limit(max(1, min(limit, 200)))
    return list((await session.execute(stmt)).scalars())


async def cancel_v1_job(
    session: AsyncSession, scheduler: JobScheduler, job_id: uuid.UUID, *, key_id: uuid.UUID | None
) -> tuple[Job, bool]:
    job = await get_job(session, job_id)
    if key_id is not None and job.key_id not in (None, key_id):
        raise AppError("job.not_found", f"No job with id {job_id}.", status=404, title="Job not found")
    if job.state.is_final:
        return job, False
    updated = await scheduler.cancel(session, job_id)
    return updated, True


async def delete_v1_job(
    session: AsyncSession,
    scheduler: JobScheduler,
    settings: Settings,
    job_id: uuid.UUID,
    *,
    key_id: uuid.UUID | None,
) -> None:
    job = await get_job(session, job_id)
    if key_id is not None and job.key_id not in (None, key_id):
        raise AppError("job.not_found", f"No job with id {job_id}.", status=404, title="Job not found")
    if not job.state.is_final:
        await scheduler.cancel(session, job_id)
    await session.delete(job)
    await session.commit()
    await asyncio.to_thread(shutil.rmtree, v1_output_dir(settings.data_dir, job_id), True)


def _scan_output_uuids(outputs_root: Path) -> list[tuple[uuid.UUID, Path]]:
    if not outputs_root.is_dir():
        return []
    out: list[tuple[uuid.UUID, Path]] = []
    for entry in outputs_root.iterdir():
        if not entry.is_dir():
            continue
        try:
            out.append((uuid.UUID(entry.name), entry))
        except ValueError:
            continue
    return out


async def cleanup_expired_v1(session: AsyncSession, data_dir: Path, retention_days: int) -> dict[str, int]:
    """Purge expired idempotency keys and expired v1 job output directories."""
    now = utcnow()
    idem_res = await session.execute(delete(V1Idempotency).where(V1Idempotency.expires_at < now))
    idempotency_deleted = int(getattr(idem_res, "rowcount", 0) or 0)

    outputs_removed = 0
    if retention_days > 0:
        outputs_root = data_dir / "v1" / "outputs"
        candidates = await asyncio.to_thread(_scan_output_uuids, outputs_root)
        if candidates:
            cutoff = now - timedelta(days=retention_days)
            ids = [jid for jid, _ in candidates]
            rows = (await session.execute(select(Job).where(Job.id.in_(ids)))).scalars()
            expired_ids = {
                job.id
                for job in rows
                if job.state.is_final and job.finished_at is not None and job.finished_at < cutoff
            }
            for jid, folder in candidates:
                if jid in expired_ids:
                    await asyncio.to_thread(shutil.rmtree, folder, True)
                    outputs_removed += 1

    await session.commit()
    return {"idempotency_deleted": idempotency_deleted, "outputs_removed": outputs_removed}
