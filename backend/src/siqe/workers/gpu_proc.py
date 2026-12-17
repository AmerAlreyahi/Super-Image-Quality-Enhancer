"""Lazy GPU worker subprocess client and NDJSON stdio worker entrypoint.

Starts on the first GPU job, keeps one model warm across sequential jobs, kills immediately on
cancellation, recovers cleanly from subprocess crashes/OOMs, and exits when idle to free VRAM.
"""

import asyncio
import contextlib
import dataclasses
import json
import os
import sys
from collections.abc import Callable
from typing import Any

from siqe.core.config import get_settings
from siqe.core.errors import AppError
from siqe.core.logging import configure_logging, get_logger
from siqe.jobs.context import (
    ActiveJobContext,
    reset_current_job_context,
    set_current_job_context,
)
from siqe.jobs.scheduler import JobCancelledError

log = get_logger(__name__)

_STDIO_LIMIT = 16 * 1024 * 1024


class GpuWorkerCrashedError(AppError):
    """Raised when the GPU worker subprocess exits unexpectedly during a job."""

    status = 503

    def __init__(self, detail: str = "The GPU worker stopped unexpectedly.") -> None:
        super().__init__(
            "gpu.worker_crashed",
            detail,
            status=503,
            title="GPU worker stopped unexpectedly",
            fix="The job will retry on a fresh worker; if it keeps crashing, try a smaller image or CPU.",
            retryable=True,
        )


def _serialize_value(value: Any) -> Any:
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        return dataclasses.asdict(value)
    if isinstance(value, list | tuple):
        return [_serialize_value(item) for item in value]
    if isinstance(value, dict):
        return {str(k): _serialize_value(v) for k, v in value.items()}
    return value


class GpuWorkerClient:
    """Manages a single lazy GPU worker child process, serialized one GPU job at a time."""

    def __init__(
        self,
        *,
        idle_exit_seconds: float | None = None,
        python_executable: str | None = None,
    ) -> None:
        self._idle_exit_seconds = (
            get_settings().gpu_idle_exit_minutes * 60.0
            if idle_exit_seconds is None
            else max(0.0, float(idle_exit_seconds))
        )
        self._python = python_executable or sys.executable
        self._proc: asyncio.subprocess.Process | None = None
        self._lock = asyncio.Lock()
        self._idle_timer: asyncio.TimerHandle | None = None
        self._bg_tasks: set[asyncio.Task[Any]] = set()
        self._killing = False
        self._seq = 0

    @property
    def is_running(self) -> bool:
        return self._proc is not None and self._proc.returncode is None

    def set_idle_exit_minutes(self, minutes: float) -> None:
        """Update idle timeout in minutes and reschedule timer if worker is idle."""
        self._idle_exit_seconds = max(0.0, float(minutes) * 60.0)
        if self.is_running and not self._lock.locked():
            self._schedule_idle_timer()

    @property
    def pid(self) -> int | None:
        return self._proc.pid if self.is_running and self._proc is not None else None

    def _cancel_idle_timer(self) -> None:
        if self._idle_timer is not None:
            self._idle_timer.cancel()
            self._idle_timer = None

    def _schedule_idle_timer(self) -> None:
        self._cancel_idle_timer()
        if self._idle_exit_seconds <= 0 or not self.is_running:
            return
        loop = asyncio.get_running_loop()
        self._idle_timer = loop.call_later(self._idle_exit_seconds, self._on_idle_timeout)

    def _on_idle_timeout(self) -> None:
        self._idle_timer = None
        if self._lock.locked() or not self.is_running:
            return
        task = asyncio.create_task(self._shutdown_idle())
        self._bg_tasks.add(task)
        task.add_done_callback(self._bg_tasks.discard)

    async def _shutdown_idle(self) -> None:
        async with self._lock:
            if self.is_running and self._idle_timer is None:
                log.info("gpu_worker.idle_exit", pid=self.pid)
                await self._terminate_proc()

    async def _ensure_started(self) -> asyncio.subprocess.Process:
        if self.is_running and self._proc is not None:
            return self._proc
        self._killing = False
        self._proc = await asyncio.create_subprocess_exec(
            self._python,
            "-m",
            "siqe.workers.gpu_proc",
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=None,
            limit=_STDIO_LIMIT,
        )
        log.info("gpu_worker.started", pid=self._proc.pid)
        return self._proc

    async def _terminate_proc(self) -> None:
        proc = self._proc
        self._proc = None
        if proc is None or proc.returncode is not None:
            return
        if proc.stdin is not None and not proc.stdin.is_closing():
            with contextlib.suppress(Exception):
                proc.stdin.write(b'{"type":"shutdown"}\n')
                await proc.stdin.drain()
                proc.stdin.close()
        try:
            await asyncio.wait_for(proc.wait(), timeout=2.0)
        except TimeoutError:
            with contextlib.suppress(ProcessLookupError):
                proc.kill()
            await proc.wait()

    def kill_current(self) -> None:
        """Immediately terminate the GPU subprocess so cancellation finishes quickly."""
        self._killing = True
        self._cancel_idle_timer()
        proc = self._proc
        if proc is not None and proc.returncode is None:
            with contextlib.suppress(ProcessLookupError):
                proc.kill()

    async def run(
        self,
        fn: str,
        args: list[Any] | None = None,
        kwargs: dict[str, Any] | None = None,
        *,
        ctx: ActiveJobContext | None = None,
    ) -> Any:
        """Execute ``fn(*args, **kwargs)`` on the GPU worker subprocess, spawning it lazily."""
        async with self._lock:
            self._cancel_idle_timer()
            if ctx is not None:
                ctx.raise_if_cancelled()

            proc = await self._ensure_started()
            assert proc.stdin is not None and proc.stdout is not None

            def _cancel_this_proc() -> None:
                if self._proc is proc and proc.returncode is None:
                    self.kill_current()

            if ctx is not None:
                ctx.register_cancel_callback(_cancel_this_proc)

            self._seq += 1
            req_id = f"g-{self._seq}"
            payload = {
                "id": req_id,
                "fn": fn,
                "args": _serialize_value(args or []),
                "kwargs": _serialize_value(kwargs or {}),
                "checkpoint": dict(ctx.checkpoint) if ctx is not None else {},
            }
            try:
                try:
                    line = (json.dumps(payload, default=str, separators=(",", ":")) + "\n").encode("utf-8")
                    proc.stdin.write(line)
                    await proc.stdin.drain()
                except (BrokenPipeError, ConnectionResetError, OSError) as exc:
                    await proc.wait()
                    self._proc = None
                    if (ctx is not None and ctx.is_cancelled()) or self._killing:
                        raise JobCancelledError("GPU job cancelled") from exc
                    raise GpuWorkerCrashedError(f"GPU worker pipe closed before running {fn}") from exc

                while True:
                    raw = await proc.stdout.readline()
                    if not raw:
                        code = await proc.wait()
                        self._proc = None
                        if (ctx is not None and ctx.is_cancelled()) or self._killing:
                            raise JobCancelledError("GPU job cancelled")
                        raise GpuWorkerCrashedError(f"GPU worker exited unexpectedly with code {code}")

                    msg = json.loads(raw.decode("utf-8"))
                    if msg.get("id") != req_id:
                        continue
                    kind = msg.get("type")
                    if kind == "progress":
                        if ctx is not None:
                            await ctx.report(
                                float(msg.get("progress", 0.0)),
                                msg.get("message"),
                                force=bool(msg.get("force", False)),
                                checkpoint=msg.get("checkpoint"),
                            )
                    elif kind == "result":
                        return msg.get("result")
                    elif kind == "error":
                        code_str = str(msg.get("code") or "internal.error")
                        if code_str == "job.cancelled" or (ctx is not None and ctx.is_cancelled()):
                            raise JobCancelledError(str(msg.get("detail") or "Cancelled"))
                        raise AppError(
                            code_str,
                            str(msg.get("detail") or "GPU job failed"),
                            status=int(msg.get("status") or 500),
                            fix=msg.get("fix"),
                            retryable=bool(msg.get("retryable", False)),
                        )
            finally:
                if ctx is not None:
                    ctx.unregister_cancel_callback(_cancel_this_proc)
                self._killing = False
                if self.is_running:
                    self._schedule_idle_timer()

    async def close(self) -> None:
        self._cancel_idle_timer()
        for task in list(self._bg_tasks):
            task.cancel()
        if self._bg_tasks:
            await asyncio.gather(*self._bg_tasks, return_exceptions=True)
        async with self._lock:
            await self._terminate_proc()


# ------------------------------------------------------------------ subprocess server


class _SubprocessJobContext:
    def __init__(self, req_id: str, proto_out: Any, checkpoint: dict[str, Any] | None = None) -> None:
        self._req_id = req_id
        self._proto_out = proto_out
        self.checkpoint: dict[str, Any] = dict(checkpoint or {})

    def is_cancelled(self) -> bool:
        return False

    def raise_if_cancelled(self) -> None:
        return None

    def register_cancel_callback(self, cb: Callable[[], Any]) -> None:
        return None

    def unregister_cancel_callback(self, cb: Callable[[], Any]) -> None:
        return None

    async def report(
        self,
        progress: float,
        message: str | None = None,
        *,
        force: bool = False,
        checkpoint: dict[str, Any] | None = None,
    ) -> None:
        if checkpoint is not None:
            self.checkpoint = dict(checkpoint)
        _write_proto(
            self._proto_out,
            {
                "type": "progress",
                "id": self._req_id,
                "progress": progress,
                "message": message,
                "force": force,
                "checkpoint": checkpoint,
            },
        )


def _write_proto(proto_out: Any, payload: dict[str, Any]) -> None:
    proto_out.write(json.dumps(payload, default=str, separators=(",", ":")) + "\n")
    proto_out.flush()


async def _dispatch_child(fn: str, args: list[Any], kwargs: dict[str, Any]) -> Any:
    if fn == "_test_echo":
        value = kwargs.get("value", args[0] if args else None)
        return {"echo": value, "pid": os.getpid()}
    if fn == "_test_sleep":
        seconds = float(kwargs.get("seconds", args[0] if args else 1.0))
        await asyncio.sleep(seconds)
        return {"slept": seconds, "pid": os.getpid()}
    if fn == "_test_crash":
        os._exit(137)

    if fn == "gpu_probe":
        from siqe.activities.selftest import gpu_probe

        return await gpu_probe(*args, **kwargs)
    if fn == "run_model":
        from siqe.activities.ai import AiRunRequest, run_model

        req = AiRunRequest(**args[1]) if len(args) > 1 and isinstance(args[1], dict) else args[1]
        return await run_model(args[0], req)
    if fn == "run_v1_model":
        from siqe.activities.ai import V1AiRunRequest, run_v1_model

        req = V1AiRunRequest(**args[1]) if len(args) > 1 and isinstance(args[1], dict) else args[1]
        return await run_v1_model(args[0], req)
    if fn == "flow_ai_gpu":
        from siqe.activities.flows import StepCall, flow_ai_gpu

        call = StepCall(**args[0]) if args and isinstance(args[0], dict) else args[0]
        return await flow_ai_gpu(call)
    if fn == "forge_train_chunk":
        from siqe.activities.forge import forge_train_chunk

        return await forge_train_chunk(*args, **kwargs)
    if fn == "forge_publish":
        from siqe.activities.forge import forge_publish

        return await forge_publish(*args, **kwargs)
    if fn == "forge_export_onnx":
        from siqe.activities.forge import forge_export_onnx

        return await forge_export_onnx(*args, **kwargs)

    raise AppError("gpu.unknown_task", f"Unknown GPU worker function: {fn}", status=400, retryable=False)


async def _child_main() -> None:
    proto_out = sys.stdout
    # Never allow model/library prints to corrupt the NDJSON pipe on stdout.
    sys.stdout = sys.stderr
    settings = get_settings()
    configure_logging(settings)

    from siqe.db.session import dispose_engine

    loop = asyncio.get_running_loop()

    def _read_line() -> str:
        return sys.stdin.readline()

    try:
        while True:
            raw = await loop.run_in_executor(None, _read_line)
            if not raw:
                break
            req = json.loads(raw)
            if req.get("type") == "shutdown":
                break
            req_id = str(req["id"])
            fn = str(req["fn"])
            args = list(req.get("args") or [])
            kwargs = dict(req.get("kwargs") or {})
            sub_ctx = _SubprocessJobContext(req_id, proto_out, req.get("checkpoint"))
            token = set_current_job_context(sub_ctx)
            try:
                result = await _dispatch_child(fn, args, kwargs)
                _write_proto(proto_out, {"type": "result", "id": req_id, "result": result})
            except AppError as exc:
                _write_proto(
                    proto_out,
                    {
                        "type": "error",
                        "id": req_id,
                        "code": exc.code,
                        "detail": exc.detail,
                        "status": exc.status,
                        "fix": exc.fix,
                        "retryable": bool(exc.extra.get("retryable", False)),
                    },
                )
            except Exception as exc:
                code = getattr(exc, "type", None) or "internal.error"
                non_retryable = getattr(exc, "non_retryable", None)
                details = getattr(exc, "details", None)
                fix = (
                    details[0].get("fix")
                    if isinstance(details, tuple | list) and details and isinstance(details[0], dict)
                    else None
                )
                _write_proto(
                    proto_out,
                    {
                        "type": "error",
                        "id": req_id,
                        "code": str(code),
                        "detail": str(exc),
                        "status": 500,
                        "fix": fix,
                        "retryable": non_retryable is not True,
                    },
                )
            finally:
                reset_current_job_context(token)
    finally:
        await dispose_engine()


def main() -> None:
    asyncio.run(_child_main())


if __name__ == "__main__":
    main()
