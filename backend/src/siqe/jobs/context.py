"""ContextVar binding the active job execution handle across in-process and subprocess runners."""

from collections.abc import Callable
from contextvars import ContextVar, Token
from typing import Any, Protocol


class ActiveJobContext(Protocol):
    checkpoint: dict[str, Any]

    def is_cancelled(self) -> bool: ...

    def raise_if_cancelled(self) -> None: ...

    def register_cancel_callback(self, cb: Callable[[], Any]) -> None: ...

    def unregister_cancel_callback(self, cb: Callable[[], Any]) -> None: ...

    async def report(
        self,
        progress: float,
        message: str | None = None,
        *,
        force: bool = False,
        checkpoint: dict[str, Any] | None = None,
    ) -> None: ...


_current_job_ctx: ContextVar[ActiveJobContext | None] = ContextVar("siqe_job_ctx", default=None)


def get_current_job_context() -> ActiveJobContext | None:
    """Return the active job execution context if running inside JobScheduler or gpu_proc."""
    return _current_job_ctx.get()


def set_current_job_context(ctx: ActiveJobContext | None) -> Token[ActiveJobContext | None]:
    return _current_job_ctx.set(ctx)


def reset_current_job_context(token: Token[ActiveJobContext | None]) -> None:
    _current_job_ctx.reset(token)
