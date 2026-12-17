"""Durable SQLite-backed job scheduler with priority queues, checkpoints, retries, and SSE progress."""

import asyncio
import contextlib
import inspect
import os
import time
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import case, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from siqe.core.errors import AppError, ServiceUnavailableError
from siqe.core.logging import get_logger
from siqe.db.base import utcnow
from siqe.db.models import Job, JobEvent, JobState
from siqe.db.session import get_sessionmaker
from siqe.events.bus import get_local_hub, publish
from siqe.jobs.context import reset_current_job_context, set_current_job_context
from siqe.jobs.records import JOB_EVENT, apply_update, create_job, get_job, job_to_dict

log = get_logger(__name__)

PRIORITY_RANK: dict[str, int] = {
    "interactive": 0,
    "batch": 1,
    "train": 2,
}

CancelCallback = Callable[[], Any]


class JobCancelledError(Exception):
    """Raised inside a running job handler when cancellation is requested."""


class JobYielded(Exception):
    """Raised by a batch/training handler to yield its queue slot to higher-priority work."""


@dataclass(slots=True)
class RegisteredHandler:
    kind: str
    fn: Callable[["JobContext"], Awaitable[dict[str, Any] | None]]
    queue: str = "cpu"
    max_attempts: int = 3


class JobContext:
    """Execution handle passed to a scheduled job handler for progress, checkpoints, and cancel checks."""

    def __init__(
        self,
        *,
        job_id: uuid.UUID,
        kind: str,
        params: dict[str, Any],
        checkpoint: dict[str, Any] | None,
        sessionmaker: async_sessionmaker[AsyncSession],
        cancel_event: asyncio.Event,
        lease_seconds: float,
        progress_initial: float = 0.0,
        message_initial: str = "",
        title: str = "",
        queue: str = "cpu",
        sse_min_interval: float = 0.25,
        db_write_interval: float = 5.0,
    ) -> None:
        self.job_id = job_id
        self.kind = kind
        self.title = title
        self.queue = queue
        self.params = params
        self.checkpoint: dict[str, Any] = dict(checkpoint or {})
        self._sessionmaker = sessionmaker
        self._cancel_event = cancel_event
        self._lease_seconds = lease_seconds
        self._cancel_callbacks: list[CancelCallback] = []
        self._cancel_tasks: set[asyncio.Task[Any]] = set()
        self._sse_min_interval = sse_min_interval
        self._db_write_interval = db_write_interval
        self._last_sse_emit = 0.0
        self._last_db_write = time.monotonic()
        self._progress = progress_initial
        self._message = message_initial

    def is_cancelled(self) -> bool:
        return self._cancel_event.is_set()

    def raise_if_cancelled(self) -> None:
        if self._cancel_event.is_set():
            raise JobCancelledError(f"Job {self.job_id} was cancelled")

    def register_cancel_callback(self, cb: CancelCallback) -> None:
        """Register a hook invoked immediately when cancellation is requested."""
        self._cancel_callbacks.append(cb)
        if self._cancel_event.is_set():
            self._invoke_callback(cb)

    def unregister_cancel_callback(self, cb: CancelCallback) -> None:
        """Remove a previously registered cancel hook once the step releases its resource."""
        with contextlib.suppress(ValueError):
            self._cancel_callbacks.remove(cb)

    def _trigger_cancel(self) -> None:
        self._cancel_event.set()
        for cb in list(self._cancel_callbacks):
            self._invoke_callback(cb)

    def _invoke_callback(self, cb: CancelCallback) -> None:
        try:
            res = cb()
            if inspect.iscoroutine(res):
                task: asyncio.Task[Any] = asyncio.create_task(res)
                self._cancel_tasks.add(task)
                task.add_done_callback(self._cancel_tasks.discard)
            elif inspect.isawaitable(res):

                async def _await(awaitable: Awaitable[Any]) -> Any:
                    return await awaitable

                task = asyncio.create_task(_await(res))
                self._cancel_tasks.add(task)
                task.add_done_callback(self._cancel_tasks.discard)
        except Exception as exc:  # pragma: no cover - defensive log
            log.warning("scheduler.cancel_callback_failed", error=str(exc))

    async def report(
        self,
        progress: float,
        message: str | None = None,
        *,
        force: bool = False,
        checkpoint: dict[str, Any] | None = None,
    ) -> None:
        """Publish progress over SSE (<= 4/s) and persist to SQLite at most every 5 s unless forced."""
        self._progress = max(self._progress, min(1.0, max(0.0, progress)))
        if message is not None:
            self._message = message[:2000]
        if checkpoint is not None:
            self.checkpoint = dict(checkpoint)

        now = time.monotonic()
        if force or now - self._last_sse_emit >= self._sse_min_interval:
            self._last_sse_emit = now
            hub = get_local_hub()
            if hub is not None:
                hub.dispatch(
                    {
                        "type": JOB_EVENT,
                        "data": {
                            "id": str(self.job_id),
                            "kind": self.kind,
                            "title": self.title,
                            "state": JobState.running.value,
                            "progress": round(self._progress, 4),
                            "message": self._message,
                        },
                    }
                )

        if force or checkpoint is not None or (now - self._last_db_write >= self._db_write_interval):
            self._last_db_write = now
            async with self._sessionmaker() as session:
                job = await get_job(session, self.job_id, for_update=True)
                if not job.state.is_final:
                    job.progress = max(job.progress, self._progress)
                    if message is not None:
                        job.message = self._message
                    if checkpoint is not None:
                        job.checkpoint = dict(checkpoint)
                    job.lease_until = utcnow() + timedelta(seconds=self._lease_seconds)
                    job.updated_at = utcnow()
                await session.commit()

    async def save_checkpoint(self, data: dict[str, Any]) -> None:
        """Persist checkpoint JSON and renew lease immediately."""
        self.checkpoint = dict(data)
        self._last_db_write = time.monotonic()
        async with self._sessionmaker() as session:
            job = await get_job(session, self.job_id, for_update=True)
            if not job.state.is_final:
                job.checkpoint = dict(data)
                job.lease_until = utcnow() + timedelta(seconds=self._lease_seconds)
                job.updated_at = utcnow()
            await session.commit()


class JobScheduler:
    """In-process event-driven durable job runner backed by SQLite/PostgreSQL."""

    def __init__(
        self,
        sessionmaker: async_sessionmaker[AsyncSession] | None = None,
        *,
        cpu_concurrency: int | None = None,
        gpu_concurrency: int = 1,
        lease_seconds: float = 300.0,
        retry_base_seconds: float = 2.0,
        db_write_interval: float = 5.0,
    ) -> None:
        self._sessionmaker = sessionmaker
        default_cpu = max(1, os.cpu_count() or 2)
        self._limits: dict[str, int] = {
            "cpu": max(1, cpu_concurrency if cpu_concurrency and cpu_concurrency > 0 else default_cpu),
            "gpu": max(1, gpu_concurrency),
        }
        self._lease_seconds = lease_seconds
        self._retry_base_seconds = retry_base_seconds
        self._db_write_interval = db_write_interval
        self._handlers: dict[str, RegisteredHandler] = {}
        self._active: dict[uuid.UUID, tuple[asyncio.Task[None], JobContext]] = {}
        self._bg_tasks: set[asyncio.Task[Any]] = set()
        self._wake_event = asyncio.Event()
        self._stop_event = asyncio.Event()
        self._loop_task: asyncio.Task[None] | None = None

    def _sm(self) -> async_sessionmaker[AsyncSession]:
        if self._sessionmaker is not None:
            return self._sessionmaker
        return get_sessionmaker()

    def register(
        self,
        kind: str,
        handler: Callable[[JobContext], Awaitable[dict[str, Any] | None]],
        *,
        queue: str = "cpu",
        max_attempts: int = 3,
    ) -> None:
        self._handlers[kind] = RegisteredHandler(
            kind=kind, fn=handler, queue=queue, max_attempts=max_attempts
        )

    def wake(self) -> None:
        self._wake_event.set()

    @property
    def is_running(self) -> bool:
        return self._loop_task is not None and not self._loop_task.done()

    def schedule_wake(self, session: AsyncSession) -> None:
        """Wake the scheduler once ``session`` commits."""
        callbacks = session.info.setdefault("_after_commit", [])
        if isinstance(callbacks, list):
            callbacks.append(self.wake)

    async def enqueue(
        self,
        session: AsyncSession,
        *,
        kind: str,
        title: str,
        params: dict[str, Any],
        priority: str = "interactive",
        queue: str | None = None,
        client_ref: str | None = None,
        key_id: uuid.UUID | None = None,
        max_attempts: int | None = None,
    ) -> Job:
        """Create a queued job and wake the scheduler once its transaction commits."""
        spec = self._handlers.get(kind)
        resolved_queue = queue or (spec.queue if spec else "cpu")
        resolved_attempts = max_attempts if max_attempts is not None else (spec.max_attempts if spec else 3)
        job = await create_job(
            session,
            kind=kind,
            title=title,
            params=params,
            priority=priority,
            queue=resolved_queue,
            client_ref=client_ref,
            key_id=key_id,
            max_attempts=resolved_attempts,
        )
        self.schedule_wake(session)
        return job

    async def cancel(self, session: AsyncSession, job_id: uuid.UUID) -> Job:
        """Cancel a queued job immediately or signal a running job to stop."""
        job = await get_job(session, job_id, for_update=True)
        if job.state.is_final:
            return job

        job.cancel_requested = True
        if job.state == JobState.queued:
            job.state = JobState.cancelled
            job.finished_at = utcnow()
            job.message = "Cancelled."
            job.updated_at = utcnow()
            session.add(JobEvent(job_id=job.id, event="cancelled", detail={"at": "queued"}))
            await publish(session, JOB_EVENT, job_to_dict(job))
            return job

        session.add(JobEvent(job_id=job.id, event="cancel_requested", detail={}))
        job.updated_at = utcnow()
        await publish(session, JOB_EVENT, job_to_dict(job))
        callbacks = session.info.setdefault("_after_commit", [])
        if isinstance(callbacks, list):
            callbacks.append(lambda jid=job.id: self._signal_cancel(jid))
        return job

    def _signal_cancel(self, job_id: uuid.UUID) -> None:
        entry = self._active.get(job_id)
        if entry is not None:
            _task, ctx = entry
            ctx._trigger_cancel()

    async def recover_on_start(self) -> int:
        """Requeue any jobs left in ``running`` state after an unclean shutdown."""
        async with self._sm()() as session:
            rows = list((await session.execute(select(Job).where(Job.state == JobState.running))).scalars())
            for job in rows:
                job.state = JobState.queued
                job.lease_until = None
                job.run_after = None
                job.message = "Recovered after server restart."
                job.updated_at = utcnow()
                session.add(JobEvent(job_id=job.id, event="recovered", detail={"attempt": job.attempt}))
                await publish(session, JOB_EVENT, job_to_dict(job))
            await session.commit()
        if rows:
            self.wake()
        return len(rows)

    async def has_waiting_interactive(self, queue: str = "gpu") -> bool:
        """Return True if an interactive job is waiting in the given queue."""
        now = utcnow()
        async with self._sm()() as session:
            row = (
                await session.execute(
                    select(Job.id)
                    .where(
                        Job.queue == queue,
                        Job.state == JobState.queued,
                        Job.priority == "interactive",
                        (Job.run_after.is_(None)) | (Job.run_after <= now),
                    )
                    .limit(1)
                )
            ).scalar_one_or_none()
            return row is not None

    async def start(self) -> None:
        if self._loop_task is not None and not self._loop_task.done():
            return
        self._stop_event.clear()
        await self.recover_on_start()
        self._loop_task = asyncio.create_task(self._run_loop(), name="siqe-job-scheduler")
        self.wake()

    async def stop(self) -> None:
        self._stop_event.set()
        self._wake_event.set()
        if self._loop_task is not None:
            self._loop_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._loop_task
            self._loop_task = None
        if self._active:
            entries = list(self._active.values())
            for _task, ctx in entries:
                ctx._trigger_cancel()
            tasks = [task for task, _ctx in entries]
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            self._active.clear()
        if self._bg_tasks:
            bg = list(self._bg_tasks)
            for task in bg:
                task.cancel()
            await asyncio.gather(*bg, return_exceptions=True)
            self._bg_tasks.clear()

    def _spawn_webhook(self, job_id: uuid.UUID) -> None:
        from siqe.jobs.webhooks import deliver_job_webhook

        task = asyncio.create_task(deliver_job_webhook(self._sm(), job_id))
        self._bg_tasks.add(task)
        task.add_done_callback(self._bg_tasks.discard)

    async def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            self._wake_event.clear()
            try:
                next_run_after = await self._dispatch_ready()
            except Exception as exc:  # pragma: no cover - defensive guard
                log.exception("scheduler.dispatch_failed", error=str(exc))
                next_run_after = None

            if self._stop_event.is_set():
                break
            if self._wake_event.is_set():
                continue

            if next_run_after is not None:
                delay = max(0.01, (next_run_after - utcnow()).total_seconds())
                with contextlib.suppress(TimeoutError):
                    await asyncio.wait_for(self._wake_event.wait(), timeout=delay)
            else:
                await self._wake_event.wait()

    def _active_in_queue(self, queue: str) -> int:
        return sum(1 for _task, ctx in self._active.values() if ctx.queue == queue)

    async def _reclaim_expired_leases(self, session: AsyncSession, now: datetime) -> int:
        """Requeue any ``running`` rows whose lease expired while no longer in ``_active``."""
        rows = list(
            (
                await session.execute(
                    select(Job).where(
                        Job.state == JobState.running,
                        Job.lease_until.is_not(None),
                        Job.lease_until < now,
                    )
                )
            ).scalars()
        )
        reclaimed = 0
        for job in rows:
            if job.id in self._active:
                continue
            job.state = JobState.queued
            job.lease_until = None
            job.run_after = None
            job.message = "Requeued after worker lease expired."
            job.updated_at = now
            session.add(JobEvent(job_id=job.id, event="lease_expired", detail={"attempt": job.attempt}))
            await publish(session, JOB_EVENT, job_to_dict(job))
            reclaimed += 1
        return reclaimed

    async def _dispatch_ready(self) -> Any:
        now = utcnow()
        priority_expr = case(PRIORITY_RANK, value=Job.priority, else_=99)

        async with self._sm()() as session:
            await self._reclaim_expired_leases(session, now)
            for queue_name, limit in self._limits.items():
                while self._active_in_queue(queue_name) < limit:
                    stmt = (
                        select(Job)
                        .where(
                            Job.queue == queue_name,
                            Job.state == JobState.queued,
                            (Job.run_after.is_(None)) | (Job.run_after <= now),
                        )
                        .order_by(priority_expr.asc(), Job.created_at.asc())
                        .limit(1)
                    )
                    job = (await session.execute(stmt)).scalar_one_or_none()
                    if job is None:
                        break
                    spec = self._handlers.get(job.kind)
                    if spec is None:
                        await apply_update(
                            session,
                            job.id,
                            state=JobState.failed,
                            message=f"No handler registered for job kind '{job.kind}'.",
                            error={"code": "scheduler.unknown_kind", "detail": job.kind},
                        )
                        session.add(
                            JobEvent(
                                job_id=job.id,
                                event="failed",
                                detail={"code": "scheduler.unknown_kind", "kind": job.kind},
                            )
                        )
                        continue

                    if job.cancel_requested:
                        await apply_update(
                            session,
                            job.id,
                            state=JobState.cancelled,
                            message="Cancelled.",
                        )
                        session.add(JobEvent(job_id=job.id, event="cancelled", detail={"at": "claim"}))
                        continue

                    job.state = JobState.running
                    job.attempt += 1
                    job.started_at = job.started_at or now
                    job.lease_until = now + timedelta(seconds=self._lease_seconds)
                    job.run_after = None
                    job.updated_at = now
                    session.add(
                        JobEvent(
                            job_id=job.id,
                            event="started",
                            detail={"attempt": job.attempt, "queue": queue_name},
                        )
                    )
                    await publish(session, JOB_EVENT, job_to_dict(job))
                    await session.commit()

                    cancel_event = asyncio.Event()
                    if job.cancel_requested:
                        cancel_event.set()
                    ctx = JobContext(
                        job_id=job.id,
                        kind=job.kind,
                        title=job.title,
                        queue=queue_name,
                        params=dict(job.params or {}),
                        checkpoint=dict(job.checkpoint or {}),
                        sessionmaker=self._sm(),
                        cancel_event=cancel_event,
                        lease_seconds=self._lease_seconds,
                        progress_initial=job.progress,
                        message_initial=job.message,
                        db_write_interval=self._db_write_interval,
                    )
                    task = asyncio.create_task(
                        self._run_job(job.id, job.attempt, job.max_attempts, spec, ctx),
                        name=f"job-{job.id}",
                    )
                    self._active[job.id] = (task, ctx)

            await session.commit()
            next_delayed = (
                await session.execute(
                    select(Job.run_after)
                    .where(Job.state == JobState.queued, Job.run_after.is_not(None))
                    .order_by(Job.run_after.asc())
                    .limit(1)
                )
            ).scalar_one_or_none()
            return next_delayed

    async def _run_job(
        self,
        job_id: uuid.UUID,
        attempt: int,
        max_attempts: int,
        spec: RegisteredHandler,
        ctx: JobContext,
    ) -> None:
        token = set_current_job_context(ctx)
        try:
            if ctx.is_cancelled():
                raise JobCancelledError("Cancelled before execution")
            result = await spec.fn(ctx)
            if ctx.is_cancelled():
                raise JobCancelledError("Cancelled before completion")

            async with self._sm()() as session:
                await apply_update(
                    session,
                    job_id,
                    state=JobState.succeeded,
                    progress=1.0,
                    message="Done." if not ctx._message else ctx._message,
                    result=result or {},
                )
                session.add(JobEvent(job_id=job_id, event="succeeded", detail={"attempt": attempt}))
                await session.commit()
            self._spawn_webhook(job_id)
        except JobYielded as exc:
            async with self._sm()() as session:
                job = await get_job(session, job_id, for_update=True)
                if not job.state.is_final:
                    job.state = JobState.queued
                    job.attempt = max(0, job.attempt - 1)
                    job.lease_until = None
                    job.run_after = None
                    job.message = (str(exc) or "Yielded to higher-priority job.")[:2000]
                    job.updated_at = utcnow()
                    session.add(JobEvent(job_id=job_id, event="yielded", detail={"attempt": attempt}))
                    await publish(session, JOB_EVENT, job_to_dict(job))
                await session.commit()
        except (JobCancelledError, asyncio.CancelledError):
            if self._stop_event.is_set() and not ctx.is_cancelled():
                # Server shutdown while running: leave in running so recover_on_start() resumes next boot.
                return
            async with self._sm()() as session:
                await apply_update(
                    session,
                    job_id,
                    state=JobState.cancelled,
                    message="Cancelled.",
                )
                session.add(JobEvent(job_id=job_id, event="cancelled", detail={"attempt": attempt}))
                await session.commit()
            self._spawn_webhook(job_id)
        except Exception as exc:
            retryable = _is_retryable(exc)
            error_payload = _format_error(exc)
            terminal_webhook = False
            async with self._sm()() as session:
                job = await get_job(session, job_id, for_update=True)
                if job.cancel_requested:
                    await apply_update(session, job_id, state=JobState.cancelled, message="Cancelled.")
                    session.add(JobEvent(job_id=job_id, event="cancelled", detail={"attempt": attempt}))
                    terminal_webhook = True
                elif retryable and attempt < max_attempts:
                    delay = self._retry_base_seconds * (2 ** max(0, attempt - 1))
                    job.state = JobState.queued
                    job.lease_until = None
                    job.run_after = utcnow() + timedelta(seconds=delay)
                    job.error = error_payload
                    job.message = f"Retrying in {delay:.1f}s: {error_payload.get('detail', exc)}"[:2000]
                    job.updated_at = utcnow()
                    session.add(
                        JobEvent(
                            job_id=job_id,
                            event="retry",
                            detail={"attempt": attempt, "delay_seconds": delay, "error": error_payload},
                        )
                    )
                    await publish(session, JOB_EVENT, job_to_dict(job))
                else:
                    await apply_update(
                        session,
                        job_id,
                        state=JobState.failed,
                        message=str(error_payload.get("detail", exc))[:2000],
                        error=error_payload,
                    )
                    session.add(
                        JobEvent(
                            job_id=job_id,
                            event="failed",
                            detail={"attempt": attempt, "error": error_payload},
                        )
                    )
                    terminal_webhook = True
                await session.commit()
            if terminal_webhook:
                self._spawn_webhook(job_id)
        finally:
            reset_current_job_context(token)
            self._active.pop(job_id, None)
            if not self._stop_event.is_set():
                self.wake()


def _format_error(exc: Exception) -> dict[str, Any]:
    if isinstance(exc, AppError):
        return exc.to_problem()
    code = getattr(exc, "type", None)
    if isinstance(code, str) and code:
        payload: dict[str, Any] = {"code": code, "detail": str(exc)}
        details = getattr(exc, "details", None)
        if isinstance(details, tuple | list) and details and isinstance(details[0], dict):
            fix = details[0].get("fix")
            if fix:
                payload["fix"] = str(fix)
        return payload
    return {"code": "internal.error", "detail": str(exc)}


def _is_retryable(exc: Exception) -> bool:
    if isinstance(exc, ServiceUnavailableError):
        return True
    if isinstance(exc, AppError):
        return bool(exc.extra.get("retryable", False))
    return getattr(exc, "non_retryable", False) is not True
