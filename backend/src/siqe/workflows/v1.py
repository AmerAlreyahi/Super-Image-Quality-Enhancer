"""Deterministic Temporal workflow for decoupled /api/v1 AI jobs."""

import asyncio
from datetime import timedelta
from typing import Any

from temporalio import workflow
from temporalio.common import RetryPolicy
from temporalio.exceptions import ActivityError, ApplicationError, CancelledError

with workflow.unsafe.imports_passed_through():
    from siqe.activities.ai import (
        TORCH_ARCHS,
        V1AiRunRequest,
        discard_v1_outputs,
        run_v1_background,
        run_v1_model,
    )
    from siqe.activities.jobs import JobUpdate
    from siqe.ai.manifest import MODELS_BY_ID
    from siqe.core.config import CPU_TASK_QUEUE, GPU_TASK_QUEUE
    from siqe.workflows.assets import QUICK, _failure, _update

V1_RUN = RetryPolicy(maximum_attempts=3, initial_interval=timedelta(seconds=10))


@workflow.defn
class V1AiRunWorkflow:
    """Run an AI model on a /api/v1 input directly without creating Library assets or previews."""

    @workflow.run
    async def run(self, job_id: str, request: V1AiRunRequest) -> dict[str, Any]:
        spec = MODELS_BY_ID.get(request.model_id)
        await _update(JobUpdate(job_id, state="running", message="Waiting for the AI worker"))
        on_gpu = not request.on_cpu and (spec is None or spec.arch in TORCH_ARCHS)
        try:
            result: dict[str, Any] = await workflow.execute_activity(
                run_v1_model if on_gpu else run_v1_background,
                args=[job_id, request],
                task_queue=GPU_TASK_QUEUE if on_gpu else CPU_TASK_QUEUE,
                schedule_to_start_timeout=timedelta(hours=12),
                start_to_close_timeout=timedelta(hours=8),
                heartbeat_timeout=timedelta(minutes=3),
                retry_policy=V1_RUN,
            )
        except (asyncio.CancelledError, ActivityError) as exc:
            cancelled = isinstance(exc, asyncio.CancelledError) or isinstance(exc.cause, CancelledError)
            await workflow.execute_activity(
                discard_v1_outputs,
                job_id,
                task_queue=CPU_TASK_QUEUE,
                start_to_close_timeout=timedelta(minutes=1),
                retry_policy=QUICK,
            )
            if cancelled:
                await _update(JobUpdate(job_id, state="cancelled", message="Cancelled"))
                raise
            assert isinstance(exc, ActivityError)
            code, message = _failure(exc)
            await _update(
                JobUpdate(job_id, state="failed", message=message, error={"code": code, "message": message})
            )
            raise ApplicationError(message, type=code, non_retryable=True) from exc

        prov = result["provenance"]
        out0 = result["outputs"][0]
        message = f"{out0['width']:,} × {out0['height']:,} in {prov['seconds']:.0f} s on {prov['device']}"
        await _update(JobUpdate(job_id, state="succeeded", progress=1.0, message=message, result=result))
        return result
