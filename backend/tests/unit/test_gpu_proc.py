import asyncio
import time
from pathlib import Path

import pytest
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from siqe.db.models import Job, JobState
from siqe.db.session import create_engine_for_url, init_sqlite_schema
from siqe.jobs.scheduler import JobContext, JobScheduler
from siqe.workers.gpu_proc import GpuWorkerClient, GpuWorkerCrashedError


async def _sqlite_sm(tmp_path: Path) -> tuple[AsyncEngine, async_sessionmaker]:
    engine = create_engine_for_url(f"sqlite+aiosqlite:///{tmp_path / 'gpu.db'}")
    await init_sqlite_schema(engine)
    return engine, async_sessionmaker(engine, expire_on_commit=False)


async def test_gpu_proc_lazy_start_and_warm_reuse() -> None:
    client = GpuWorkerClient(idle_exit_seconds=10.0)
    assert client.is_running is False
    try:
        r1 = await client.run("_test_echo", ["hello"])
        assert client.is_running is True
        pid1 = client.pid
        assert r1["echo"] == "hello"
        assert r1["pid"] == pid1

        r2 = await client.run("_test_echo", ["world"])
        assert r2["echo"] == "world"
        assert r2["pid"] == pid1
    finally:
        await client.close()
        assert client.is_running is False


async def test_gpu_proc_idle_auto_exit() -> None:
    client = GpuWorkerClient(idle_exit_seconds=0.25)
    try:
        r1 = await client.run("_test_echo", [1])
        pid1 = r1["pid"]
        assert client.is_running is True

        for _ in range(30):
            if not client.is_running:
                break
            await asyncio.sleep(0.05)
        assert client.is_running is False

        r2 = await client.run("_test_echo", [2])
        assert r2["pid"] != pid1
    finally:
        await client.close()


async def test_gpu_proc_kill_on_cancel_within_budget(tmp_path: Path) -> None:
    engine, sm = await _sqlite_sm(tmp_path)
    client = GpuWorkerClient(idle_exit_seconds=10.0)
    scheduler = JobScheduler(sm, gpu_concurrency=1)
    started = asyncio.Event()

    async def slow_gpu(ctx: JobContext) -> dict[str, object]:
        started.set()
        return dict(await client.run("_test_sleep", [10.0], ctx=ctx))

    scheduler.register("gpu.sleep", slow_gpu, queue="gpu")
    await scheduler.start()
    try:
        async with sm() as session:
            job = await scheduler.enqueue(session, kind="gpu.sleep", title="sleep", params={})
            job_id = job.id
            await session.commit()

        await asyncio.wait_for(started.wait(), timeout=2.0)
        for _ in range(30):
            if client.is_running:
                break
            await asyncio.sleep(0.02)

        t0 = time.monotonic()
        async with sm() as session:
            await scheduler.cancel(session, job_id)
            await session.commit()

        for _ in range(50):
            async with sm() as session:
                row = await session.get(Job, job_id)
                if row and row.state == JobState.cancelled:
                    break
            await asyncio.sleep(0.02)

        elapsed = time.monotonic() - t0
        async with sm() as session:
            row = await session.get(Job, job_id)
            assert row is not None
            assert row.state == JobState.cancelled
        assert elapsed < 1.5
    finally:
        await scheduler.stop()
        await client.close()
        await engine.dispose()


async def test_gpu_proc_crash_recovers_and_retries(tmp_path: Path) -> None:
    engine, sm = await _sqlite_sm(tmp_path)
    client = GpuWorkerClient(idle_exit_seconds=10.0)
    scheduler = JobScheduler(sm, gpu_concurrency=1, retry_base_seconds=0.05)

    with pytest.raises(GpuWorkerCrashedError):
        await client.run("_test_crash")
    assert client.is_running is False

    attempts = 0

    async def crash_then_recover(ctx: JobContext) -> dict[str, object]:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return dict(await client.run("_test_crash", ctx=ctx))
        return dict(await client.run("_test_echo", ["recovered"], ctx=ctx))

    scheduler.register("gpu.crash", crash_then_recover, queue="gpu", max_attempts=3)
    await scheduler.start()
    try:
        async with sm() as session:
            job = await scheduler.enqueue(session, kind="gpu.crash", title="crash-retry", params={})
            job_id = job.id
            await session.commit()

        for _ in range(500):  # 10 s cap: retry + 2 worker spawns are slow on WSL2
            async with sm() as session:
                row = await session.get(Job, job_id)
                if row and row.state == JobState.succeeded:
                    break
            await asyncio.sleep(0.02)

        async with sm() as session:
            row = await session.get(Job, job_id)
            assert row is not None
            assert row.state == JobState.succeeded
            assert row.attempt == 2
            assert row.result and row.result["echo"] == "recovered"
    finally:
        await scheduler.stop()
        await client.close()
        await engine.dispose()
