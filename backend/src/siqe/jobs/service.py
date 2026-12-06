"""Thin job service layer used by /api/v1 routes.

Keeping orchestration calls behind these functions allows S3 (Option D) to replace Temporal
without changing the /api/v1 HTTP surface.
"""

import contextlib
import hashlib
import json
import shutil
import uuid
from datetime import timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from temporalio.service import RPCError

from siqe.core.config import Settings
from siqe.core.errors import AppError
from siqe.db.base import utcnow
from siqe.db.models import Job, JobState, V1Idempotency
from siqe.events.bus import publish
from siqe.jobs.records import JOB_EVENT, get_job, job_to_dict
from siqe.jobs.start import start_workflow
from siqe.orchestration.client import TemporalGateway
from siqe.storage.v1 import v1_output_dir
from siqe.workflows.v1 import V1AiRunWorkflow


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
    temporal: TemporalGateway,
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

    job = Job(
        kind="v1.ai",
        title=title[:200],
        params=params,
        state=JobState.queued,
        progress=0.0,
        message="",
        priority=priority,
        client_ref=client_ref,
        key_id=key_id,
    )
    session.add(job)
    await session.flush()
    job.workflow_id = f"job-{job.id}"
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
    await publish(session, JOB_EVENT, job_to_dict(job))
    await start_workflow(session, temporal, job, V1AiRunWorkflow.run, [str(job.id), request])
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
    session: AsyncSession, temporal: TemporalGateway, job_id: uuid.UUID, *, key_id: uuid.UUID | None
) -> tuple[Job, bool]:
    job = await get_job(session, job_id)
    if key_id is not None and job.key_id not in (None, key_id):
        raise AppError("job.not_found", f"No job with id {job_id}.", status=404, title="Job not found")
    if job.state.is_final:
        return job, False
    try:
        client = await temporal.client()
        await client.get_workflow_handle(job.workflow_id or f"job-{job.id}").cancel()
    except RPCError as exc:
        raise AppError("job.cancel_failed", f"Could not cancel job: {exc}", status=409) from exc
    return job, True


async def delete_v1_job(
    session: AsyncSession,
    temporal: TemporalGateway,
    settings: Settings,
    job_id: uuid.UUID,
    *,
    key_id: uuid.UUID | None,
) -> None:
    job = await get_job(session, job_id)
    if key_id is not None and job.key_id not in (None, key_id):
        raise AppError("job.not_found", f"No job with id {job_id}.", status=404, title="Job not found")
    if not job.state.is_final:
        with contextlib.suppress(AppError, RPCError):
            client = await temporal.client()
            await client.get_workflow_handle(job.workflow_id or f"job-{job.id}").cancel()
    shutil.rmtree(v1_output_dir(settings.data_dir, job_id), ignore_errors=True)
    await session.delete(job)
    await session.commit()
