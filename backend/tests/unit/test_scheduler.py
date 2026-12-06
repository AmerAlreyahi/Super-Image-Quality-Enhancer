import asyncio
import datetime
import time
import uuid
from pathlib import Path

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from siqe.core.errors import AppError
from siqe.db.base import utcnow
from siqe.db.models import (
    ApiKey,
    ForgeMetric,
    ForgeProject,
    ForgeRun,
    Job,
    JobEvent,
    JobState,
    V1Idempotency,
    V1Input,
)
from siqe.db.session import create_engine_for_url, init_sqlite_schema
from siqe.events.bus import EventHub, get_local_hub, publish
from siqe.jobs.scheduler import JobContext, JobScheduler


async def _sqlite_sessionmaker(tmp_path: Path) -> tuple[AsyncEngine, async_sessionmaker]:
    db_path = tmp_path / "state" / "siqe.db"
    engine = create_engine_for_url(f"sqlite+aiosqlite:///{db_path}")
    await init_sqlite_schema(engine)
    return engine, async_sessionmaker(engine, expire_on_commit=False)


async def test_sqlite_wal_pragmas_and_orm_roundtrip(tmp_path: Path) -> None:
    engine, sm = await _sqlite_sessionmaker(tmp_path)
    try:
        async with sm() as session:
            mode = (await session.execute(text("PRAGMA journal_mode"))).scalar_one()
            fk = (await session.execute(text("PRAGMA foreign_keys"))).scalar_one()
            assert str(mode).lower() == "wal"
            assert int(fk) == 1

            key = ApiKey(
                id=uuid.uuid4(),
                name="lucidra",
                prefix="siqe_abc",
                hash="h" * 64,
                scopes=["run", "embed"],
            )
            project = ForgeProject(id=uuid.uuid4(), name="p1", graph={"nodes": []})
            run = ForgeRun(id=uuid.uuid4(), project_id=project.id, project_name="p1")
            inp = V1Input(
                sha256="a" * 64,
                width=100,
                height=100,
                format="png",
                size_bytes=1024,
                extension=".png",
                storage_path="/tmp/a.png",
                expires_at=utcnow() + datetime.timedelta(hours=1),
            )
            job = Job(id=uuid.uuid4(), kind="ai.run", title="upscale", params={"scale": 4})
            session.add_all([key, project, run, inp, job])
            await session.flush()
            session.add(ForgeMetric(run_id=run.id, step=1, kind="train", loss=0.123))
            session.add(
                V1Idempotency(
                    key="idem-1",
                    key_id=key.id,
                    request_hash="r" * 64,
                    job_id=job.id,
                    expires_at=utcnow() + datetime.timedelta(hours=24),
                )
            )
            await session.commit()

        async with sm() as session:
            loaded_key = (
                await session.execute(select(ApiKey).where(ApiKey.prefix == "siqe_abc"))
            ).scalar_one()
            assert loaded_key.scopes == ["run", "embed"]
            assert loaded_key.created_at.tzinfo is not None

            metric = (await session.execute(select(ForgeMetric))).scalar_one()
            assert metric.id >= 1
            assert metric.loss == 0.123
    finally:
        await engine.dispose()


async def test_in_process_event_hub_commits_and_rolls_back(tmp_path: Path) -> None:
    engine, sm = await _sqlite_sessionmaker(tmp_path)
    hub = EventHub("sqlite+aiosqlite:///unused")
    await hub.start()
    assert get_local_hub() is hub
    q = hub.subscribe()
    try:
        async with sm() as session:
            await publish(session, "job.updated", {"id": "rolled-back"})
            await session.rollback()
        assert q.empty()

        async with sm() as session:
            await publish(session, "job.updated", {"id": "committed"})
            await session.commit()

        ev = q.get_nowait()
        assert ev["type"] == "job.updated"
        assert ev["data"] == {"id": "committed"}
    finally:
        hub.unsubscribe(q)
        await hub.stop()
        assert get_local_hub() is None
        await engine.dispose()


async def test_scheduler_lifecycle_and_idle_zero_writes(tmp_path: Path) -> None:
    db_file = tmp_path / "state" / "siqe.db"
    wal_file = tmp_path / "state" / "siqe.db-wal"
    engine, sm = await _sqlite_sessionmaker(tmp_path)
    hub = EventHub(in_process=True)
    await hub.start()
    scheduler = JobScheduler(sm, cpu_concurrency=2, gpu_concurrency=1, db_write_interval=0.05)

    async def handle(ctx: JobContext) -> dict[str, object]:
        await ctx.report(0.5, "halfway", force=True, checkpoint={"tile": 2})
        return {"ok": True, "val": ctx.params["x"]}

    scheduler.register("demo.work", handle, queue="cpu")
    await scheduler.start()
    try:
        async with sm() as session:
            job = await scheduler.enqueue(session, kind="demo.work", title="Demo", params={"x": 42})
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
            assert row.result == {"ok": True, "val": 42}
            assert row.checkpoint == {"tile": 2}
            events = list(
                (
                    await session.execute(
                        select(JobEvent.event).where(JobEvent.job_id == job_id).order_by(JobEvent.id)
                    )
                ).scalars()
            )
            assert events == ["queued", "started", "succeeded"]

        # Verify zero DB/WAL writes while idle.
        await asyncio.sleep(0.05)
        db_stat_1 = (db_file.stat().st_mtime_ns, db_file.stat().st_size)
        wal_stat_1 = (wal_file.stat().st_mtime_ns, wal_file.stat().st_size) if wal_file.exists() else (0, 0)
        await asyncio.sleep(0.25)
        db_stat_2 = (db_file.stat().st_mtime_ns, db_file.stat().st_size)
        wal_stat_2 = (wal_file.stat().st_mtime_ns, wal_file.stat().st_size) if wal_file.exists() else (0, 0)
        assert db_stat_1 == db_stat_2
        assert wal_stat_1 == wal_stat_2
    finally:
        await scheduler.stop()
        await hub.stop()
        await engine.dispose()


async def test_scheduler_priority_and_waiting_interactive(tmp_path: Path) -> None:
    engine, sm = await _sqlite_sessionmaker(tmp_path)
    scheduler = JobScheduler(sm, gpu_concurrency=1)
    order: list[str] = []
    release_first = asyncio.Event()
    first_started = asyncio.Event()

    async def gpu_task(ctx: JobContext) -> dict[str, object]:
        order.append(str(ctx.params["name"]))
        if ctx.params["name"] == "first-train":
            first_started.set()
            await release_first.wait()
        return {"name": ctx.params["name"]}

    scheduler.register("gpu.task", gpu_task, queue="gpu")

    async with sm() as session:
        await scheduler.enqueue(
            session, kind="gpu.task", title="t0", params={"name": "first-train"}, priority="train"
        )
        await session.commit()

    await scheduler.start()
    try:
        await asyncio.wait_for(first_started.wait(), timeout=2.0)

        async with sm() as session:
            j_batch = await scheduler.enqueue(
                session, kind="gpu.task", title="b", params={"name": "batch"}, priority="batch"
            )
            j_train = await scheduler.enqueue(
                session, kind="gpu.task", title="t", params={"name": "train"}, priority="train"
            )
            j_inter = await scheduler.enqueue(
                session, kind="gpu.task", title="i", params={"name": "interactive"}, priority="interactive"
            )
            await session.commit()

        assert await scheduler.has_waiting_interactive("gpu") is True
        release_first.set()

        for _ in range(50):
            async with sm() as session:
                rows = [await session.get(Job, j.id) for j in (j_batch, j_train, j_inter)]
                if all(r is not None and r.state == JobState.succeeded for r in rows):
                    break
            await asyncio.sleep(0.02)

        assert order == ["first-train", "interactive", "batch", "train"]
        assert await scheduler.has_waiting_interactive("gpu") is False
    finally:
        await scheduler.stop()
        await engine.dispose()


async def test_scheduler_cancellation_queued_and_running(tmp_path: Path) -> None:
    engine, sm = await _sqlite_sessionmaker(tmp_path)
    scheduler = JobScheduler(sm, gpu_concurrency=1)
    running_started = asyncio.Event()
    callback_called = asyncio.Event()

    async def slow_gpu(ctx: JobContext) -> dict[str, object]:
        ctx.register_cancel_callback(lambda: callback_called.set())
        running_started.set()
        while True:
            ctx.raise_if_cancelled()
            await asyncio.sleep(0.01)

    scheduler.register("gpu.slow", slow_gpu, queue="gpu")
    await scheduler.start()
    try:
        async with sm() as session:
            running_job = await scheduler.enqueue(session, kind="gpu.slow", title="running", params={})
            await session.commit()

        await asyncio.wait_for(running_started.wait(), timeout=2.0)

        async with sm() as session:
            queued_job = await scheduler.enqueue(session, kind="gpu.slow", title="queued", params={})
            await session.commit()

        async with sm() as session:
            q_cancelled = await scheduler.cancel(session, queued_job.id)
            assert q_cancelled.state == JobState.cancelled
            await scheduler.cancel(session, running_job.id)
            await session.commit()

        await asyncio.wait_for(callback_called.wait(), timeout=2.0)

        for _ in range(50):
            async with sm() as session:
                row = await session.get(Job, running_job.id)
                if row and row.state == JobState.cancelled:
                    break
            await asyncio.sleep(0.02)

        async with sm() as session:
            row = await session.get(Job, running_job.id)
            assert row is not None
            assert row.state == JobState.cancelled
    finally:
        await scheduler.stop()
        await engine.dispose()


async def test_scheduler_retry_backoff_and_non_retryable(tmp_path: Path) -> None:
    engine, sm = await _sqlite_sessionmaker(tmp_path)
    scheduler = JobScheduler(sm, retry_base_seconds=0.05)
    attempts = 0

    async def flaky(ctx: JobContext) -> dict[str, object]:
        nonlocal attempts
        attempts += 1
        if attempts < 3:
            raise RuntimeError("transient blip")
        return {"attempts": attempts}

    async def fatal(_ctx: JobContext) -> dict[str, object]:
        raise AppError("model.not_installed", "Missing model", status=400, retryable=False)

    scheduler.register("demo.flaky", flaky, max_attempts=3)
    scheduler.register("demo.fatal", fatal, max_attempts=3)
    await scheduler.start()
    try:
        async with sm() as session:
            j_flaky = await scheduler.enqueue(session, kind="demo.flaky", title="flaky", params={})
            j_fatal = await scheduler.enqueue(session, kind="demo.fatal", title="fatal", params={})
            await session.commit()

        for _ in range(80):
            async with sm() as session:
                r1 = await session.get(Job, j_flaky.id)
                r2 = await session.get(Job, j_fatal.id)
                if r1 and r2 and r1.state == JobState.succeeded and r2.state == JobState.failed:
                    break
            await asyncio.sleep(0.02)

        async with sm() as session:
            r1 = await session.get(Job, j_flaky.id)
            r2 = await session.get(Job, j_fatal.id)
            assert r1 is not None and r1.state == JobState.succeeded
            assert r1.attempt == 3
            assert r2 is not None and r2.state == JobState.failed
            assert r2.attempt == 1
    finally:
        await scheduler.stop()
        await engine.dispose()


async def test_scheduler_recover_on_start_with_checkpoint(tmp_path: Path) -> None:
    engine, sm = await _sqlite_sessionmaker(tmp_path)
    seen_checkpoint: dict[str, object] = {}

    async with sm() as session:
        crashed = Job(
            id=uuid.uuid4(),
            kind="demo.resume",
            title="resume",
            state=JobState.running,
            queue="cpu",
            attempt=1,
            checkpoint={"last_tile": 7},
            started_at=utcnow(),
            lease_until=utcnow() + datetime.timedelta(minutes=5),
        )
        session.add(crashed)
        await session.commit()
        crashed_id = crashed.id

    scheduler = JobScheduler(sm)

    async def resume_fn(ctx: JobContext) -> dict[str, object]:
        seen_checkpoint.update(ctx.checkpoint)
        await ctx.save_checkpoint({"last_tile": 10})
        return {"resumed_from": ctx.checkpoint.get("last_tile")}

    scheduler.register("demo.resume", resume_fn)
    await scheduler.start()
    try:
        for _ in range(50):
            async with sm() as session:
                row = await session.get(Job, crashed_id)
                if row and row.state == JobState.succeeded:
                    break
            await asyncio.sleep(0.02)

        assert seen_checkpoint == {"last_tile": 7}
        async with sm() as session:
            row = await session.get(Job, crashed_id)
            assert row is not None
            assert row.state == JobState.succeeded
            assert row.checkpoint == {"last_tile": 10}
            events = list(
                (
                    await session.execute(
                        select(JobEvent.event).where(JobEvent.job_id == crashed_id).order_by(JobEvent.id)
                    )
                ).scalars()
            )
            assert events == ["recovered", "started", "succeeded"]
    finally:
        await scheduler.stop()
        await engine.dispose()
        assert time.monotonic() > 0
