"""Progress reporting from inside job handlers and worker subprocesses."""

import time
import uuid
from typing import Any

from siqe.db.models import JobState
from siqe.db.session import session_scope
from siqe.jobs.context import get_current_job_context
from siqe.jobs.records import apply_update


class ProgressReporter:
    def __init__(self, job_id: str, *, start: float = 0.0, span: float = 1.0, min_interval: float = 0.25):
        self.job_id = uuid.UUID(job_id)
        self.start = start
        self.span = span
        self.min_interval = min_interval
        self._last_write = 0.0

    async def report(
        self,
        fraction: float,
        message: str | None = None,
        *,
        force: bool = False,
        details: dict[str, Any] | None = None,
    ) -> None:
        """Report throttled progress and persist checkpoints through the active JobContext."""
        overall = self.start + self.span * max(0.0, min(1.0, fraction))
        ctx = get_current_job_context()
        if ctx is not None:
            ctx.raise_if_cancelled()
            await ctx.report(overall, message, force=force, checkpoint=details)
            return
        now = time.monotonic()
        if not force and now - self._last_write < self.min_interval:
            return
        self._last_write = now
        async with session_scope() as session:
            await apply_update(session, self.job_id, progress=overall, message=message)

    async def state(self, state: JobState, message: str | None = None) -> None:
        async with session_scope() as session:
            await apply_update(session, self.job_id, state=state, message=message)


class HeartbeatOnly:
    """Checks cooperative cancellation during long CPU/flow steps without writing progress rows."""

    async def report(
        self,
        fraction: float,
        message: str | None = None,
        *,
        force: bool = False,
        details: dict[str, Any] | None = None,
    ) -> None:
        ctx = get_current_job_context()
        if ctx is not None:
            ctx.raise_if_cancelled()
