import asyncio
from datetime import timedelta
from typing import Any

from temporalio import workflow
from temporalio.common import RetryPolicy
from temporalio.exceptions import ActivityError, ApplicationError
from temporalio.exceptions import TimeoutError as ActivityTimeout

with workflow.unsafe.imports_passed_through():
    from siqe.activities.assets import AssetFailure, mark_asset_failed, prepare_asset
    from siqe.activities.jobs import JobUpdate, update_job
    from siqe.core.config import CPU_TASK_QUEUE

QUICK = RetryPolicy(maximum_attempts=5, initial_interval=timedelta(seconds=1))
HEAVY = RetryPolicy(maximum_attempts=3, initial_interval=timedelta(seconds=5))


UNEXPECTED = "job.unexpected"
UNEXPECTED_MESSAGE = (
    "Something unexpected went wrong. The details are in the worker's log (docker compose logs worker)."
)


def _failure(exc: ActivityError) -> tuple[str, str]:
    """The code and message a job shows. Only typed errors (dotted codes) say what happened;
    anything else is logged and shown as job.unexpected, so internals never reach the UI."""
    cause = exc.cause or exc
    code = str(getattr(cause, "type", None) or type(cause).__name__)
    message = str(getattr(cause, "message", None) or cause)
    if "." in code:
        return code, message
    if isinstance(cause, ActivityTimeout):
        return "job.timed_out", (
            "A worker stopped responding (it may have restarted or run out of memory). Try again; "
            "if it keeps happening, check docker compose logs."
        )
    if workflow.in_workflow():
        workflow.logger.warning("activity failed unexpectedly: %s: %s", code, message)
    return UNEXPECTED, UNEXPECTED_MESSAGE


async def _update(update: JobUpdate) -> None:
    await workflow.execute_activity(
        update_job,
        update,
        task_queue=CPU_TASK_QUEUE,
        start_to_close_timeout=timedelta(seconds=30),
        retry_policy=QUICK,
    )


@workflow.defn
class IngestAssetWorkflow:
    """Thumbnail, preview and zoom pyramid for a freshly uploaded image."""

    @workflow.run
    async def run(self, job_id: str, asset_id: str) -> dict[str, Any]:
        await _update(JobUpdate(job_id, state="running", message="Preparing previews"))
        try:
            sizes: dict[str, Any] = await workflow.execute_activity(
                prepare_asset,
                args=[job_id, asset_id],
                task_queue=CPU_TASK_QUEUE,
                start_to_close_timeout=timedelta(minutes=30),
                heartbeat_timeout=timedelta(seconds=60),
                retry_policy=HEAVY,
            )
        except asyncio.CancelledError:
            await _update(JobUpdate(job_id, state="cancelled", message="Cancelled"))
            raise
        except ActivityError as exc:
            code, message = _failure(exc)
            await workflow.execute_activity(
                mark_asset_failed,
                AssetFailure(asset_id, code, message),
                task_queue=CPU_TASK_QUEUE,
                start_to_close_timeout=timedelta(seconds=30),
                retry_policy=QUICK,
            )
            await _update(
                JobUpdate(job_id, state="failed", message=message, error={"code": code, "message": message})
            )
            raise ApplicationError(message, type=code, non_retryable=True) from exc
        await _update(JobUpdate(job_id, state="succeeded", message="Ready", result=sizes))
        return sizes
