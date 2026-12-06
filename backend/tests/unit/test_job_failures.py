"""What a failed job shows: typed AppError codes keep their details; internals stay hidden."""

from siqe.core.errors import AppError
from siqe.jobs.handlers import _UNEXPECTED, _extract_failure
from siqe.workers.gpu_proc import GpuWorkerCrashedError


def test_typed_errors_keep_their_code_and_message() -> None:
    err = AppError("image.unreadable", "This image is damaged.", status=422, fix="Use a valid file.")
    assert _extract_failure(err) == ("image.unreadable", "This image is damaged.", "Use a valid file.")


def test_unexpected_errors_never_show_internals() -> None:
    err = RuntimeError("Error: unable to call dzsave\n  VipsJpeg: premature end")
    code, message, _fix = _extract_failure(err)
    assert code == _UNEXPECTED
    assert "dzsave" not in message and "Vips" not in message


def test_gpu_worker_crash_keeps_typed_retryable_code() -> None:
    err = GpuWorkerCrashedError()
    code, message, fix = _extract_failure(err)
    assert code == "gpu.worker_crashed"
    assert "unexpectedly" in message
    assert fix is not None
    assert err.extra.get("retryable") is True
