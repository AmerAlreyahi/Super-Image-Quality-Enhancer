"""Unit tests for Forge training yielding to interactive AI jobs."""

import sys
import uuid
from types import SimpleNamespace
from typing import Any

import pytest

from siqe.activities import forge as forge_activities
from siqe.workflows.forge import ForgeTrainWorkflow


class _FakeAsyncSession:
    def __init__(self, row: object | None) -> None:
        self._row = row

    async def execute(self, _stmt: Any) -> Any:
        row = self._row

        class _Res:
            def scalar_one_or_none(self) -> object | None:
                return row

        return _Res()


class _FakeScope:
    def __init__(self, row: object | None) -> None:
        self._row = row

    async def __aenter__(self) -> _FakeAsyncSession:
        return _FakeAsyncSession(self._row)

    async def __aexit__(self, *_: object) -> None:
        return None


async def test_has_waiting_interactive_job(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(forge_activities, "session_scope", lambda: _FakeScope(uuid.uuid4()))
    assert await forge_activities._has_waiting_interactive_job() is True

    monkeypatch.setattr(forge_activities, "session_scope", lambda: _FakeScope(None))
    assert await forge_activities._has_waiting_interactive_job() is False


async def test_forge_train_chunk_yields_when_interactive_waiting(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    spec = SimpleNamespace(run_id="r1")
    settings = SimpleNamespace(steps=100)
    fake_runtime = SimpleNamespace(pick_device=lambda _pref: "cpu", device_name=lambda _d: "CPU")

    def fake_train_chunk(_spec: Any, _device: str, _budget: float, *, should_stop: Any, **_kw: Any) -> Any:
        import time

        deadline = time.monotonic() + 5.0
        while not should_stop() and time.monotonic() < deadline:
            time.sleep(0.05)
        return SimpleNamespace(step=42, done=False)

    fake_trainer = SimpleNamespace(train_chunk=fake_train_chunk)
    monkeypatch.setitem(sys.modules, "siqe.ai.runtime", fake_runtime)
    monkeypatch.setitem(sys.modules, "siqe.forge.trainer", fake_trainer)

    async def fake_run_spec(_run_id: str) -> tuple[Any, Any, None]:
        return spec, settings, None

    async def fake_record(*_args: Any, **_kwargs: Any) -> None:
        return None

    async def fake_waiting() -> bool:
        return True

    class FakeReporter:
        def __init__(self, *_args: Any) -> None:
            pass

        async def report(self, *_args: Any, **_kwargs: Any) -> None:
            return None

    monkeypatch.setattr(forge_activities, "_run_spec", fake_run_spec)
    monkeypatch.setattr(forge_activities, "_record_chunk", fake_record)
    monkeypatch.setattr(forge_activities, "_has_waiting_interactive_job", fake_waiting)
    monkeypatch.setattr(forge_activities, "_RunReporter", FakeReporter)

    ticks = iter([0.0, 2.0, 2.5, 3.0, 3.5])
    monkeypatch.setattr(forge_activities.time, "monotonic", lambda: next(ticks, 10.0))

    result = await forge_activities.forge_train_chunk("r1")
    assert result == {"step": 42, "done": False, "yielded": True}


async def test_forge_train_workflow_sleeps_when_chunk_yielded(monkeypatch: pytest.MonkeyPatch) -> None:
    from siqe.workflows import forge as forge_wf

    sleeps: list[float] = []
    chunks = iter(
        [{"step": 10, "done": False, "yielded": True}, {"step": 20, "done": True, "yielded": False}]
    )

    class FakeHandle:
        def __init__(self, res: dict[str, Any]) -> None:
            self._res = res

        def done(self) -> bool:
            return True

        def __await__(self) -> Any:
            async def _ret() -> dict[str, Any]:
                return self._res

            return _ret().__await__()

    async def fake_exec(fn: Any, *args: Any, **kwargs: Any) -> Any:
        if fn is forge_wf.forge_run_start:
            return {"paused": False}
        if fn is forge_wf.forge_run_finish:
            return {"state": args[1] if len(args) > 1 else kwargs.get("args", [None, "succeeded"])[1]}
        return {}

    def fake_start(fn: Any, *_args: Any, **_kwargs: Any) -> FakeHandle:
        assert fn is forge_wf.forge_train_chunk
        return FakeHandle(next(chunks))

    async def fake_wait_condition(cond: Any) -> None:
        assert cond() is True

    async def fake_sleep(seconds: float) -> None:
        sleeps.append(seconds)

    monkeypatch.setattr(forge_wf.workflow, "execute_activity", fake_exec)
    monkeypatch.setattr(forge_wf.workflow, "start_activity", fake_start)
    monkeypatch.setattr(forge_wf.workflow, "wait_condition", fake_wait_condition)
    monkeypatch.setattr(forge_wf.workflow, "sleep", fake_sleep)

    wf = ForgeTrainWorkflow()
    out = await wf.run("r1")
    assert out == {"state": "succeeded"}
    assert sleeps == [2]
