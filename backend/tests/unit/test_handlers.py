import asyncio
from pathlib import Path
from unittest.mock import AsyncMock

from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from siqe.db.models import Job, JobState
from siqe.db.session import create_engine_for_url, init_sqlite_schema
from siqe.jobs import handlers
from siqe.jobs.progress import ProgressReporter
from siqe.jobs.scheduler import JobContext, JobScheduler, JobYielded
from siqe.workers.gpu_proc import GpuWorkerClient


async def _sqlite_sm(tmp_path: Path) -> tuple[AsyncEngine, async_sessionmaker]:
    engine = create_engine_for_url(f"sqlite+aiosqlite:///{tmp_path / 'handlers.db'}")
    await init_sqlite_schema(engine)
    return engine, async_sessionmaker(engine, expire_on_commit=False)


async def test_register_all_handlers_covers_all_kinds(tmp_path: Path) -> None:
    engine, sm = await _sqlite_sm(tmp_path)
    gpu = GpuWorkerClient(idle_exit_seconds=10.0)
    scheduler = JobScheduler(sm)
    try:
        handlers.register_all_handlers(scheduler, gpu)
        for kind in handlers.JOB_KINDS:
            assert kind in scheduler._handlers
    finally:
        await gpu.close()
        await engine.dispose()


async def test_progress_reporter_forwards_to_job_context(tmp_path: Path) -> None:
    engine, sm = await _sqlite_sm(tmp_path)
    scheduler = JobScheduler(sm)

    async def work(ctx: JobContext) -> dict[str, object]:
        reporter = ProgressReporter(str(ctx.job_id), start=0.0, span=1.0)
        await reporter.report(0.6, "tile 6/10", force=True, details={"done": 6})
        return {"progress_seen": round(ctx._progress, 2)}

    scheduler.register("demo.progress", work, queue="cpu")
    await scheduler.start()
    try:
        async with sm() as session:
            job = await scheduler.enqueue(session, kind="demo.progress", title="progress", params={})
            job_id = job.id
            await session.commit()

        for _ in range(50):
            async with sm() as session:
                row = await session.get(Job, job_id)
                if row and row.state == JobState.succeeded:
                    break
            await asyncio.sleep(0.02)

        async with sm() as session:
            row = await session.get(Job, job_id)
            assert row is not None
            assert row.state == JobState.succeeded
            assert row.checkpoint == {"done": 6}
            assert row.result == {"progress_seen": 0.6}
    finally:
        await scheduler.stop()
        await engine.dispose()


async def test_selftest_handler_runs_cpu_and_gpu_probes(tmp_path: Path, monkeypatch: object) -> None:
    engine, sm = await _sqlite_sm(tmp_path)
    gpu = GpuWorkerClient(idle_exit_seconds=10.0)
    scheduler = JobScheduler(sm)
    handlers.register_all_handlers(scheduler, gpu)

    fake_cpu = AsyncMock(return_value={"cores": 8, "ok": True})
    fake_gpu_run = AsyncMock(return_value={"device": "cpu", "device_name": "CPU only", "ok": True})
    monkeypatch.setattr(handlers, "cpu_probe", fake_cpu)  # type: ignore[attr-defined]
    monkeypatch.setattr(gpu, "run", fake_gpu_run)  # type: ignore[attr-defined]

    await scheduler.start()
    try:
        async with sm() as session:
            job = await scheduler.enqueue(session, kind="system.self_test", title="Self-test", params={})
            job_id = job.id
            await session.commit()

        for _ in range(50):
            async with sm() as session:
                row = await session.get(Job, job_id)
                if row and row.state == JobState.succeeded:
                    break
            await asyncio.sleep(0.02)

        async with sm() as session:
            row = await session.get(Job, job_id)
            assert row is not None
            assert row.state == JobState.succeeded
            assert row.result == {
                "cpu": {"cores": 8, "ok": True},
                "gpu": {"device": "cpu", "device_name": "CPU only", "ok": True},
            }
            assert "All checks passed" in row.message
        fake_cpu.assert_awaited_once_with(str(job_id))
        assert fake_gpu_run.await_args is not None
        assert fake_gpu_run.await_args.args[:2] == ("gpu_probe", [str(job_id)])
    finally:
        await scheduler.stop()
        await gpu.close()
        await engine.dispose()


async def test_job_yielded_preempts_train_for_interactive(tmp_path: Path) -> None:
    engine, sm = await _sqlite_sm(tmp_path)
    scheduler = JobScheduler(sm, gpu_concurrency=1)
    log_order: list[str] = []
    chunk1_done = asyncio.Event()
    interactive_queued = asyncio.Event()
    chunks = 0

    async def train_fn(ctx: JobContext) -> dict[str, object]:
        nonlocal chunks
        chunks += 1
        log_order.append(f"train-chunk-{chunks}")
        if chunks == 1:
            chunk1_done.set()
            await interactive_queued.wait()
            if await scheduler.has_waiting_interactive("gpu"):
                raise JobYielded("Yielding to interactive")
        return {"chunks": chunks}

    async def interactive_fn(ctx: JobContext) -> dict[str, object]:
        log_order.append("interactive-ai")
        return {"done": True}

    scheduler.register("demo.train", train_fn, queue="gpu")
    scheduler.register("demo.interactive", interactive_fn, queue="gpu")
    await scheduler.start()
    try:
        async with sm() as session:
            t_job = await scheduler.enqueue(
                session, kind="demo.train", title="Train", params={}, priority="train"
            )
            t_id = t_job.id
            await session.commit()

        await asyncio.wait_for(chunk1_done.wait(), timeout=2.0)

        async with sm() as session:
            i_job = await scheduler.enqueue(
                session, kind="demo.interactive", title="Interactive", params={}, priority="interactive"
            )
            i_id = i_job.id
            await session.commit()
        interactive_queued.set()

        for _ in range(80):
            async with sm() as session:
                rt = await session.get(Job, t_id)
                ri = await session.get(Job, i_id)
                if rt and ri and rt.state == JobState.succeeded and ri.state == JobState.succeeded:
                    break
            await asyncio.sleep(0.02)

        assert log_order == ["train-chunk-1", "interactive-ai", "train-chunk-2"]
    finally:
        await scheduler.stop()
        await engine.dispose()
