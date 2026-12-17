"""Reading and updating job rows. Shared by the API and by worker activities."""

import uuid
from collections.abc import Sequence
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from siqe.core.errors import NotFoundError
from siqe.db.base import utcnow
from siqe.db.models import ApiKey, Job, JobEvent, JobState
from siqe.events.bus import publish

JOB_EVENT = "job.updated"

_ORIGIN_BY_PREFIX: tuple[tuple[str, str], ...] = (
    ("flow.", "Flow"),
    ("ai.", "Enhance"),
    ("forge.", "Training"),
    ("model.", "Models"),
    ("v1.", "API"),
    ("system.", "System"),
)


def default_origin(kind: str) -> str:
    """Human-readable origin label inferred from a job's kind when no API key is attached."""
    for prefix, label in _ORIGIN_BY_PREFIX:
        if kind.startswith(prefix):
            return label
    return "System"


async def origins_for_jobs(session: AsyncSession, jobs: Sequence[Job]) -> dict[uuid.UUID, str]:
    """Resolve job origins in bulk, preferring Connected App key name when ``key_id`` is set."""
    key_ids = list({job.key_id for job in jobs if job.key_id is not None})
    names: dict[uuid.UUID, str] = {}
    if key_ids:
        rows = (await session.execute(select(ApiKey.id, ApiKey.name).where(ApiKey.id.in_(key_ids)))).all()
        names = {kid: name for kid, name in rows}
    return {
        job.id: (names.get(job.key_id) if job.key_id is not None else None) or default_origin(job.kind)
        for job in jobs
    }


async def create_job(
    session: AsyncSession,
    *,
    kind: str,
    title: str,
    params: dict[str, Any],
    priority: str = "interactive",
    queue: str = "cpu",
    client_ref: str | None = None,
    key_id: uuid.UUID | None = None,
    max_attempts: int = 3,
) -> Job:
    """Create a queued Job row with its initial JobEvent and emit ``job.updated``."""
    job = Job(
        kind=kind,
        title=title[:200],
        params=params,
        state=JobState.queued,
        progress=0.0,
        message="",
        priority=priority,
        queue=queue,
        max_attempts=max(1, max_attempts),
        client_ref=client_ref,
        key_id=key_id,
    )
    session.add(job)
    await session.flush()
    job.workflow_id = f"job-{job.id}"
    session.add(
        JobEvent(
            job_id=job.id,
            event="queued",
            detail={"priority": priority, "queue": queue},
        )
    )
    await publish(session, JOB_EVENT, job_to_dict(job))
    return job


def job_to_dict(job: Job, *, origin: str | None = None) -> dict[str, Any]:
    return {
        "id": str(job.id),
        "kind": job.kind,
        "title": job.title,
        "state": job.state.value,
        "progress": round(job.progress, 4),
        "message": job.message,
        "params": job.params,
        "result": job.result,
        "error": job.error,
        "origin": origin if origin is not None else default_origin(job.kind),
        "created_at": job.created_at.isoformat() if job.created_at else None,
        "started_at": job.started_at.isoformat() if job.started_at else None,
        "finished_at": job.finished_at.isoformat() if job.finished_at else None,
    }


async def get_job(session: AsyncSession, job_id: uuid.UUID, *, for_update: bool = False) -> Job:
    stmt = select(Job).where(Job.id == job_id)
    if for_update:
        stmt = stmt.with_for_update()
    job = (await session.execute(stmt)).scalar_one_or_none()
    if job is None:
        raise NotFoundError("job.not_found", f"No job with id {job_id}.", title="Job not found")
    return job


async def list_jobs(session: AsyncSession, limit: int = 50, *, asset_id: str | None = None) -> list[Job]:
    bounded = max(1, min(limit, 200))
    if asset_id is None:
        stmt = select(Job).order_by(Job.created_at.desc()).limit(bounded)
        return list((await session.execute(stmt)).scalars())
    # Scan recent ai.run jobs cleanly across both SQLite and PostgreSQL without dialect JSON ops.
    stmt = select(Job).where(Job.kind == "ai.run").order_by(Job.created_at.desc()).limit(500)
    matches = [
        j
        for j in (await session.execute(stmt)).scalars()
        if str((j.params or {}).get("asset_id") or "") == asset_id
    ]
    return matches[:bounded]


async def list_job_events(session: AsyncSession, job_id: uuid.UUID) -> list[JobEvent]:
    await get_job(session, job_id)
    stmt = select(JobEvent).where(JobEvent.job_id == job_id).order_by(JobEvent.id.asc())
    return list((await session.execute(stmt)).scalars())


async def apply_update(
    session: AsyncSession,
    job_id: uuid.UUID,
    *,
    state: JobState | None = None,
    progress: float | None = None,
    message: str | None = None,
    result: dict[str, Any] | None = None,
    error: dict[str, Any] | None = None,
) -> Job:
    """Update a job and publish the change. Final states are never overwritten."""
    job = await get_job(session, job_id, for_update=True)
    if job.state.is_final:
        return job
    if state is not None and state != job.state:
        job.state = state
        if state == JobState.running and job.started_at is None:
            job.started_at = utcnow()
        if state.is_final:
            job.finished_at = utcnow()
            if state == JobState.succeeded:
                job.progress = 1.0
    if progress is not None:
        job.progress = max(job.progress, min(1.0, max(0.0, progress)))
    if message is not None:
        job.message = message[:2000]
    if result is not None:
        job.result = result
    if error is not None:
        job.error = error
    job.updated_at = utcnow()
    await session.flush()
    await publish(session, JOB_EVENT, job_to_dict(job))
    return job
