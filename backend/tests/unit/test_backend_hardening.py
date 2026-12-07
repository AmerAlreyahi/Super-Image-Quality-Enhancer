"""Regression and unit tests for backend bug fixes, durability, and optimizations."""

import asyncio
import datetime
import uuid
from pathlib import Path
from typing import Any

import numpy as np
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker
from starlette.requests import Request

from siqe.ai.tiling import Rect, _prepare_batch
from siqe.api.deps import events_dep, scheduler_dep, settings_dep
from siqe.api.v1 import router as v1_router_mod
from siqe.core.config import Settings
from siqe.core.errors import register_error_handlers
from siqe.db.base import utcnow
from siqe.db.models import Job, JobEvent, JobState, V1Idempotency
from siqe.db.session import create_engine_for_url, get_session, init_sqlite_schema
from siqe.events.bus import EventHub
from siqe.jobs.scheduler import JobContext, JobScheduler
from siqe.jobs.service import cleanup_expired_v1
from siqe.storage.v1 import v1_output_dir
from siqe.system import resources as sys_resources
from siqe.workers.gpu_proc import GpuWorkerClient


async def _sqlite_sm(tmp_path: Path) -> tuple[AsyncEngine, async_sessionmaker]:
    engine = create_engine_for_url(f"sqlite+aiosqlite:///{tmp_path / 'hardening.db'}")
    await init_sqlite_schema(engine)
    return engine, async_sessionmaker(engine, expire_on_commit=False)


async def test_v1_capabilities_with_local_gpu(tmp_path: Path, monkeypatch: Any) -> None:
    """Calling /api/v1/capabilities on a GPU host must not fail with UnboundLocalError."""
    engine, sm = await _sqlite_sm(tmp_path)
    app = FastAPI()
    register_error_handlers(app)
    app.include_router(v1_router_mod.router, prefix="/api")

    settings = Settings(data_dir=tmp_path / "data", fake_models=False)
    hub = EventHub(in_process=True)
    scheduler = JobScheduler(sm)

    async def _override_session() -> Any:
        async with sm() as session:
            yield session
            await session.commit()

    app.dependency_overrides[get_session] = _override_session
    app.dependency_overrides[settings_dep] = lambda: settings
    app.dependency_overrides[events_dep] = lambda: hub
    app.dependency_overrides[scheduler_dep] = lambda: scheduler

    monkeypatch.setattr(
        v1_router_mod,
        "gpu_devices",
        lambda: [
            {
                "index": 0,
                "name": "NVIDIA GeForce RTX 3090",
                "memory_total_bytes": 24 * 1024**3,
                "memory_free_bytes": 22 * 1024**3,
            }
        ],
    )
    try:
        with TestClient(app) as client:
            resp = client.get("/api/v1/capabilities")
        assert resp.status_code == 200
        body = resp.json()
        cuda = next((d for d in body["devices"] if d["id"] == "cuda:0"), None)
        assert cuda is not None
        assert cuda["name"] == "NVIDIA GeForce RTX 3090"
        assert cuda["vram_mb"] == 24 * 1024
        upscale = next(t for t in body["tasks"] if t["task"] == "upscale")
        assert any("cuda:0" in m["devices"] for m in upscale["models"])
    finally:
        await engine.dispose()


async def test_gpu_proc_scoped_cancel_does_not_kill_next_job(tmp_path: Path) -> None:
    """Cancelling an already-finished job's context must not kill a subsequent GPU job's worker."""
    engine, sm = await _sqlite_sm(tmp_path)
    client = GpuWorkerClient(idle_exit_seconds=10.0)
    try:
        ctx_a = JobContext(
            job_id=uuid.uuid4(),
            kind="ai.run",
            params={},
            checkpoint=None,
            sessionmaker=sm,
            cancel_event=asyncio.Event(),
            lease_seconds=60.0,
        )
        res_a = await client.run("_test_echo", ["first"], ctx=ctx_a)
        pid_a = res_a["pid"]

        # Trigger cancel on ctx_a after it relinquished the GPU lock.
        ctx_a._trigger_cancel()
        assert client.is_running is True

        ctx_b = JobContext(
            job_id=uuid.uuid4(),
            kind="ai.run",
            params={},
            checkpoint=None,
            sessionmaker=sm,
            cancel_event=asyncio.Event(),
            lease_seconds=60.0,
        )
        res_b = await client.run("_test_echo", ["second"], ctx=ctx_b)
        assert res_b["echo"] == "second"
        assert res_b["pid"] == pid_a
    finally:
        await client.close()
        await engine.dispose()


async def test_scheduler_reclaims_expired_leases(tmp_path: Path) -> None:
    """Stale running jobs whose lease expired while no longer active must be requeued."""
    engine, sm = await _sqlite_sm(tmp_path)
    scheduler = JobScheduler(sm)
    job_id = uuid.uuid4()
    try:
        async with sm() as session:
            session.add(
                Job(
                    id=job_id,
                    kind="ai.run",
                    title="stale job",
                    state=JobState.running,
                    attempt=1,
                    lease_until=utcnow() - datetime.timedelta(seconds=30),
                )
            )
            await session.commit()

        async with sm() as session:
            reclaimed = await scheduler._reclaim_expired_leases(session, utcnow())
            await session.commit()
        assert reclaimed == 1

        async with sm() as session:
            refreshed = await session.get(Job, job_id)
            assert refreshed is not None
            assert refreshed.state == JobState.queued
            assert refreshed.lease_until is None
            events = list(
                (await session.execute(select(JobEvent).where(JobEvent.job_id == job_id))).scalars()
            )
            assert any(e.event == "lease_expired" for e in events)
    finally:
        await engine.dispose()


async def test_sse_replay_deduplicates_events() -> None:
    """_sse_stream should not emit the same event ID twice if queued during replay."""
    hub = EventHub(in_process=True)
    await hub.start()
    jid = str(uuid.uuid4())
    hub.dispatch({"type": "job.updated", "data": {"id": jid, "state": "queued", "progress": 0.0}})
    hub.dispatch({"type": "job.updated", "data": {"id": jid, "state": "running", "progress": 0.5}})

    disconnected = asyncio.Event()

    async def _receive() -> dict[str, Any]:
        await disconnected.wait()
        return {"type": "http.disconnect"}

    scope = {
        "type": "http",
        "method": "GET",
        "path": "/api/v1/events",
        "headers": [],
        "query_string": b"",
    }
    request = Request(scope, receive=_receive)

    # First, manually inspect replay + dedup by feeding a duplicate _event_id into the subscriber queue.
    gen = v1_router_mod._sse_stream(request, hub, {jid}, last_event_id=0)
    frames: list[str] = []
    # Read both replayed frames (ids 1 and 2)
    frames.append(await anext(gen))
    frames.append(await anext(gen))
    # Inject a duplicate event with id <= 2 directly onto subscriber queues before next iteration
    dup_ev = {
        "type": "job.updated",
        "data": {"id": jid, "state": "running", "progress": 0.5},
        "_event_id": 2,
    }
    fresh_ev = {
        "type": "job.updated",
        "data": {"id": jid, "state": "succeeded", "progress": 1.0},
        "_event_id": 3,
    }
    for q in hub._subscribers:
        q.put_nowait(dup_ev)
        q.put_nowait(fresh_ev)

    # Next read from live loop must skip id=2 and yield id=3 directly!
    frames.append(await anext(gen))
    disconnected.set()
    await gen.aclose()
    await hub.stop()

    assert len(frames) == 3
    assert "id: 1\n" in frames[0]
    assert "id: 2\n" in frames[1]
    assert "id: 3\n" in frames[2]


async def test_cleanup_expired_v1_purges_idempotency_and_outputs(tmp_path: Path) -> None:
    """Expired V1Idempotency rows and expired v1/outputs directories should be removed on cleanup."""
    engine, sm = await _sqlite_sm(tmp_path)
    data_dir = tmp_path / "data"
    expired_job_id = uuid.uuid4()
    fresh_job_id = uuid.uuid4()
    expired_dir = v1_output_dir(data_dir, expired_job_id)
    fresh_dir = v1_output_dir(data_dir, fresh_job_id)
    expired_dir.mkdir(parents=True)
    fresh_dir.mkdir(parents=True)
    (expired_dir / "out.png").write_bytes(b"old")
    (fresh_dir / "out.png").write_bytes(b"new")

    now = utcnow()
    try:
        async with sm() as session:
            session.add_all(
                [
                    Job(
                        id=expired_job_id,
                        kind="v1.ai",
                        title="old",
                        state=JobState.succeeded,
                        finished_at=now - datetime.timedelta(days=10),
                    ),
                    Job(
                        id=fresh_job_id,
                        kind="v1.ai",
                        title="new",
                        state=JobState.succeeded,
                        finished_at=now - datetime.timedelta(days=1),
                    ),
                    V1Idempotency(
                        key="old-key",
                        key_id=None,
                        request_hash="a" * 64,
                        job_id=expired_job_id,
                        expires_at=now - datetime.timedelta(minutes=5),
                    ),
                    V1Idempotency(
                        key="fresh-key",
                        key_id=None,
                        request_hash="b" * 64,
                        job_id=fresh_job_id,
                        expires_at=now + datetime.timedelta(hours=12),
                    ),
                ]
            )
            await session.commit()

        async with sm() as session:
            summary = await cleanup_expired_v1(session, data_dir, retention_days=7)

        assert summary == {"idempotency_deleted": 1, "outputs_removed": 1}
        assert not expired_dir.exists()
        assert fresh_dir.exists()
        async with sm() as session:
            remaining_keys = list((await session.execute(select(V1Idempotency.key))).scalars())
            assert remaining_keys == ["fresh-key"]
    finally:
        await engine.dispose()


def test_prepare_batch_contiguous_single_allocation() -> None:
    """_prepare_batch returns a C-contiguous float32 tensor with exact padded values."""
    src = np.arange(32 * 32 * 3, dtype=np.float32).reshape(32, 32, 3) / (32 * 32 * 3)

    def read(rect: Rect) -> np.ndarray:
        return src[rect.y : rect.y + rect.h, rect.x : rect.x + rect.w]

    cores = [Rect(y=0, x=0, h=16, w=16), Rect(y=0, x=16, h=16, w=16)]
    windows, batch = _prepare_batch(cores, 32, 32, context=4, multiple=8, tile=16, read=read)
    assert len(windows) == 2
    assert batch.shape == (2, 3, 24, 24)
    assert batch.dtype == np.float32
    assert batch.flags["C_CONTIGUOUS"]
    np.testing.assert_allclose(batch[0, :, 4:20, 4:20], src[:16, :16].transpose(2, 0, 1))
    np.testing.assert_allclose(batch[1, :, 4:20, 4:20], src[:16, 16:32].transpose(2, 0, 1))


def test_gpu_devices_ttl_cache(monkeypatch: Any) -> None:
    """gpu_devices() caches pynvml results cleanly within its TTL window."""
    calls = 0

    def fake_probe() -> list[dict[str, Any]]:
        nonlocal calls
        calls += 1
        return [{"index": 0, "name": "Mock GPU", "memory_total_bytes": 100, "memory_free_bytes": 90}]

    monkeypatch.setattr(sys_resources, "_probe_gpu_devices", fake_probe)
    sys_resources.clear_gpu_cache()
    try:
        r1 = sys_resources.gpu_devices(ttl=10.0)
        r1[0]["name"] = "mutated"
        r2 = sys_resources.gpu_devices(ttl=10.0)
        assert calls == 1
        assert r2[0]["name"] == "Mock GPU"

        sys_resources.clear_gpu_cache()
        r3 = sys_resources.gpu_devices(ttl=10.0)
        assert calls == 2
        assert r3[0]["name"] == "Mock GPU"
    finally:
        sys_resources.clear_gpu_cache()
