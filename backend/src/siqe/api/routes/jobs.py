import uuid

from fastapi import APIRouter, Query, status

from siqe.api.deps import SchedulerDep, SessionDep
from siqe.api.schemas import JobEventOut, JobOut
from siqe.core.errors import AppError
from siqe.db.models import Job
from siqe.jobs.records import get_job, job_to_dict, list_job_events, list_jobs, origins_for_jobs

router = APIRouter(prefix="/jobs", tags=["jobs"])


def _out(job: Job, *, origin: str | None = None) -> JobOut:
    return JobOut.model_validate(job_to_dict(job, origin=origin))


@router.get("", response_model=list[JobOut], summary="Recent jobs, newest first")
async def recent_jobs(
    session: SessionDep,
    limit: int = Query(50, ge=1, le=200),
    asset_id: str | None = Query(None, description="Optional image id filter for Enhance runs."),
) -> list[JobOut]:
    rows = await list_jobs(session, limit, asset_id=asset_id)
    origins = await origins_for_jobs(session, rows)
    return [_out(j, origin=origins.get(j.id)) for j in rows]


@router.get("/{job_id}", response_model=JobOut, summary="One job")
async def one_job(job_id: uuid.UUID, session: SessionDep) -> JobOut:
    job = await get_job(session, job_id)
    origins = await origins_for_jobs(session, [job])
    return _out(job, origin=origins.get(job.id))


@router.get("/{job_id}/events", response_model=list[JobEventOut], summary="Lifecycle event log for one job")
async def job_events(job_id: uuid.UUID, session: SessionDep) -> list[JobEventOut]:
    events = await list_job_events(session, job_id)
    return [JobEventOut.model_validate(e, from_attributes=True) for e in events]


@router.post(
    "/self-test",
    response_model=JobOut,
    status_code=status.HTTP_201_CREATED,
    summary="Run the system self-test (CPU and GPU workers)",
)
async def start_self_test(session: SessionDep, scheduler: SchedulerDep) -> JobOut:
    job = await scheduler.enqueue(
        session, kind="system.self_test", title="System self-test", params={}, queue="cpu"
    )
    return _out(job)


@router.post(
    "/{job_id}/cancel",
    response_model=JobOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Ask a running job to stop",
)
async def cancel_job(job_id: uuid.UUID, session: SessionDep, scheduler: SchedulerDep) -> JobOut:
    job = await get_job(session, job_id)
    if job.state.is_final:
        raise AppError("job.already_finished", "This job has already finished.", status=409)
    updated = await scheduler.cancel(session, job_id)
    return _out(updated)
