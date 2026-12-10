"""Regression and unit tests for backend bug fixes, durability, and optimizations."""

import asyncio
import datetime
import hashlib
import os
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import numpy as np
import pyvips
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker
from starlette.requests import Request

from siqe.ai import registry as ai_registry
from siqe.ai.tiling import Rect, _prepare_batch
from siqe.api.deps import events_dep, scheduler_dep, settings_dep
from siqe.api.routes import access as access_route
from siqe.api.routes import flows as flows_route
from siqe.api.routes import forge as forge_route
from siqe.api.routes import models as models_route
from siqe.api.v1 import router as v1_router_mod
from siqe.auth import keys as auth_keys
from siqe.auth import middleware as auth_middleware
from siqe.core.config import Settings
from siqe.core.errors import register_error_handlers
from siqe.db.base import utcnow
from siqe.db.models import (
    AppSetting,
    Flow,
    FlowRun,
    ForgeDataset,
    ForgeProject,
    ForgeRun,
    Job,
    JobEvent,
    JobState,
    RunKind,
    V1Idempotency,
    V1Input,
)
from siqe.db.session import create_engine_for_url, get_session, init_sqlite_schema
from siqe.events.bus import EventHub
from siqe.forge.templates import EMPTY, TEMPLATES
from siqe.jobs.scheduler import JobContext, JobScheduler
from siqe.jobs.service import cleanup_expired_v1, cleanup_orphaned_dataset_zips
from siqe.storage.store import MediaStore
from siqe.storage.v1 import v1_input_path, v1_output_dir
from siqe.system import resources as sys_resources
from siqe.updates import service as updates_service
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
    """Expired V1Idempotency rows, expired V1Input rows/files, and expired outputs should be purged."""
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

    expired_sha = "1" * 64
    fresh_sha = "2" * 64
    expired_input_file = v1_input_path(data_dir, expired_sha, ".png")
    fresh_input_file = v1_input_path(data_dir, fresh_sha, ".png")
    expired_input_file.parent.mkdir(parents=True, exist_ok=True)
    fresh_input_file.parent.mkdir(parents=True, exist_ok=True)
    expired_input_file.write_bytes(b"old-input")
    fresh_input_file.write_bytes(b"fresh-input")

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
                    V1Input(
                        sha256=expired_sha,
                        width=8,
                        height=8,
                        format="png",
                        bit_depth=8,
                        has_alpha=False,
                        size_bytes=9,
                        extension=".png",
                        storage_path=str(expired_input_file),
                        expires_at=now - datetime.timedelta(minutes=5),
                    ),
                    V1Input(
                        sha256=fresh_sha,
                        width=8,
                        height=8,
                        format="png",
                        bit_depth=8,
                        has_alpha=False,
                        size_bytes=11,
                        extension=".png",
                        storage_path=str(fresh_input_file),
                        expires_at=now + datetime.timedelta(hours=12),
                    ),
                ]
            )
            await session.commit()

        async with sm() as session:
            summary = await cleanup_expired_v1(session, data_dir, retention_days=7)

        assert summary == {"idempotency_deleted": 1, "inputs_removed": 1, "outputs_removed": 1}
        assert not expired_dir.exists()
        assert fresh_dir.exists()
        assert not expired_input_file.exists()
        assert fresh_input_file.exists()
        async with sm() as session:
            remaining_keys = list((await session.execute(select(V1Idempotency.key))).scalars())
            remaining_inputs = list((await session.execute(select(V1Input.sha256))).scalars())
            assert remaining_keys == ["fresh-key"]
            assert remaining_inputs == [fresh_sha]
    finally:
        await engine.dispose()


async def test_cleanup_orphaned_dataset_zips(tmp_path: Path) -> None:
    """Old unreferenced dataset zips are deleted while referenced or recent zips stay."""
    engine, sm = await _sqlite_sm(tmp_path)
    data_dir = tmp_path / "data"
    uploads_dir = data_dir / "dataset_uploads"
    uploads_dir.mkdir(parents=True)

    referenced_key = uuid.uuid4().hex
    orphan_old_key = uuid.uuid4().hex
    orphan_fresh_key = uuid.uuid4().hex

    referenced_zip = uploads_dir / f"{referenced_key}.zip"
    orphan_old_zip = uploads_dir / f"{orphan_old_key}.zip"
    orphan_fresh_zip = uploads_dir / f"{orphan_fresh_key}.zip"
    for p in (referenced_zip, orphan_old_zip, orphan_fresh_zip):
        p.write_bytes(b"zip")

    old_mtime = datetime.datetime.now().timestamp() - 10 * 3600
    os.utime(referenced_zip, (old_mtime, old_mtime))
    os.utime(orphan_old_zip, (old_mtime, old_mtime))

    try:
        async with sm() as session:
            session.add(
                ForgeDataset(
                    name="ds",
                    source={"kind": "zip", "zip_key": referenced_key},
                    settings={},
                    degradation={},
                )
            )
            await session.commit()

        async with sm() as session:
            removed = await cleanup_orphaned_dataset_zips(session, data_dir, older_than_seconds=6 * 3600)

        assert removed == 1
        assert referenced_zip.exists()
        assert not orphan_old_zip.exists()
        assert orphan_fresh_zip.exists()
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


async def test_keys_endpoints_require_admin_scope(tmp_path: Path, monkeypatch: Any) -> None:
    """When key auth is active, /api/keys endpoints require the 'admin' scope."""
    engine, sm = await _sqlite_sm(tmp_path)
    app = FastAPI()
    register_error_handlers(app)
    app.include_router(access_route.router, prefix="/api")
    app.add_middleware(auth_middleware.ApiKeyAuth, enabled=True)

    settings = Settings(data_dir=tmp_path / "data", api_auth="keys")

    async def _override_session() -> Any:
        async with sm() as session:
            yield session
            await session.commit()

    @asynccontextmanager
    async def _fake_session_scope() -> Any:
        async with sm() as session:
            yield session

    app.dependency_overrides[get_session] = _override_session
    app.dependency_overrides[settings_dep] = lambda: settings
    monkeypatch.setattr(auth_middleware, "session_scope", _fake_session_scope)
    auth_keys.forget()

    try:
        async with sm() as session:
            run_key, run_secret = await auth_keys.create_key(session, "runner", scopes=["run"])
            _, admin_secret = await auth_keys.create_key(session, "admin", scopes=["run", "embed", "admin"])
            await session.commit()

        with TestClient(app) as client:
            run_hdr = {"Authorization": f"Bearer {run_secret}"}
            assert client.get("/api/keys", headers=run_hdr).json()["code"] == "auth.scope"
            assert client.post("/api/keys", json={"name": "x"}, headers=run_hdr).status_code == 403
            assert client.delete(f"/api/keys/{run_key.id}", headers=run_hdr).status_code == 403

            admin_hdr = {"Authorization": f"Bearer {admin_secret}"}
            listed = client.get("/api/keys", headers=admin_hdr)
            assert listed.status_code == 200
            created = client.post("/api/keys", json={"name": "minted"}, headers=admin_hdr)
            assert created.status_code == 201
            revoked = client.delete(f"/api/keys/{created.json()['id']}", headers=admin_hdr)
            assert revoked.status_code == 204
    finally:
        auth_keys.forget()
        await engine.dispose()


async def test_sign_in_rate_limit_and_secure_sign_out(tmp_path: Path) -> None:
    """Failed browser sign-in attempts rate-limit at 429; sign-out propagates Secure cookie flag."""
    engine, sm = await _sqlite_sm(tmp_path)
    app = FastAPI()
    register_error_handlers(app)
    app.include_router(access_route.router, prefix="/api")

    settings = Settings(data_dir=tmp_path / "data", api_auth="keys")

    async def _override_session() -> Any:
        async with sm() as session:
            yield session
            await session.commit()

    app.dependency_overrides[get_session] = _override_session
    app.dependency_overrides[settings_dep] = lambda: settings
    access_route.reset_sign_in_limiter()
    auth_keys.forget()

    try:
        async with sm() as session:
            _, valid_secret = await auth_keys.create_key(session, "valid")
            await session.commit()

        with TestClient(app) as client:
            for _ in range(access_route.SIGNIN_MAX_FAILURES):
                resp = client.post("/api/auth/session", json={"key": "siqe_wrong_secret_1234567890"})
                assert resp.status_code == 401
                assert resp.json()["code"] == "auth.invalid_key"

            blocked = client.post("/api/auth/session", json={"key": valid_secret})
            assert blocked.status_code == 429
            assert blocked.json()["code"] == "auth.rate_limited"

            access_route.reset_sign_in_limiter()
            bad_again = client.post("/api/auth/session", json={"key": "siqe_wrong_secret_1234567890"})
            assert bad_again.status_code == 401
            ok = client.post("/api/auth/session", json={"key": valid_secret})
            assert ok.status_code == 200
            assert not access_route._failed_sign_ins

            out = client.delete("/api/auth/session", headers={"X-Forwarded-Proto": "https"})
            assert out.status_code == 204
            assert "Secure" in out.headers.get("set-cookie", "")
    finally:
        access_route.reset_sign_in_limiter()
        auth_keys.forget()
        await engine.dispose()


async def test_v1_put_input_handles_integrity_error_race(tmp_path: Path, monkeypatch: Any) -> None:
    """Concurrent PUT /api/v1/inputs with the same SHA-256 recovers from IntegrityError via SAVEPOINT."""
    engine, sm = await _sqlite_sm(tmp_path)
    data_dir = tmp_path / "data"
    app = FastAPI()
    register_error_handlers(app)
    app.include_router(v1_router_mod.router, prefix="/api")

    settings = Settings(data_dir=data_dir, input_retention_hours=24)
    png_bytes = bytes(pyvips.Image.black(4, 4).write_to_buffer(".png"))
    sha = hashlib.sha256(png_bytes).hexdigest()

    first_v1_select_simulated = False

    class _EmptyScalarResult:
        def scalar_one_or_none(self) -> None:
            return None

    async def _override_session() -> Any:
        async with sm() as session:
            orig_execute = session.execute

            async def _racy_execute(statement: Any, *args: Any, **kwargs: Any) -> Any:
                nonlocal first_v1_select_simulated
                if (
                    not first_v1_select_simulated
                    and hasattr(statement, "column_descriptions")
                    and any(desc.get("entity") is V1Input for desc in statement.column_descriptions)
                ):
                    first_v1_select_simulated = True
                    return _EmptyScalarResult()
                return await orig_execute(statement, *args, **kwargs)

            object.__setattr__(session, "execute", _racy_execute)
            yield session
            await session.commit()

    app.dependency_overrides[get_session] = _override_session
    app.dependency_overrides[settings_dep] = lambda: settings
    monkeypatch.setattr(v1_router_mod, "get_store", lambda: MediaStore(data_dir))

    try:
        target = v1_input_path(data_dir, sha, ".png")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(png_bytes)
        old_exp = utcnow() - datetime.timedelta(hours=1)
        async with sm() as session:
            session.add(
                V1Input(
                    sha256=sha,
                    width=4,
                    height=4,
                    format="png",
                    bit_depth=8,
                    has_alpha=False,
                    size_bytes=len(png_bytes),
                    extension=".png",
                    storage_path=str(target),
                    expires_at=old_exp,
                )
            )
            await session.commit()

        with TestClient(app) as client:
            resp = client.put(f"/api/v1/inputs/sha256:{sha}", content=png_bytes)
        assert resp.status_code == 201
        assert first_v1_select_simulated is True

        async with sm() as session:
            refreshed = await session.get(V1Input, sha)
            assert refreshed is not None
            assert refreshed.expires_at > old_exp
    finally:
        await engine.dispose()


async def test_list_flows_and_projects_no_n_plus_1(tmp_path: Path) -> None:
    """Listing flows and Forge projects avoids N+1 queries while returning accurate aggregates."""
    engine, sm = await _sqlite_sm(tmp_path)
    app = FastAPI()
    register_error_handlers(app)
    app.include_router(flows_route.router, prefix="/api")
    app.include_router(forge_route.router, prefix="/api")

    select_queries: list[str] = []

    @event.listens_for(engine.sync_engine, "before_cursor_execute")
    def _count_sql(
        _conn: Any, _cursor: Any, statement: str, _parameters: Any, _context: Any, _executemany: bool
    ) -> None:
        if statement.lstrip().upper().startswith("SELECT"):
            select_queries.append(statement)

    async def _override_session() -> Any:
        async with sm() as session:
            yield session

    app.dependency_overrides[get_session] = _override_session
    now = utcnow()

    try:
        async with sm() as session:
            for idx in range(5):
                flow = Flow(
                    name=f"Flow {idx}",
                    document={"version": 1, "nodes": [], "edges": []},
                )
                session.add(flow)
                await session.flush()
                session.add_all(
                    [
                        FlowRun(
                            flow_id=flow.id,
                            flow_name=flow.name,
                            kind=RunKind.manual,
                            state=JobState.failed,
                            created_at=now - datetime.timedelta(minutes=10 + idx),
                        ),
                        FlowRun(
                            flow_id=flow.id,
                            flow_name=flow.name,
                            kind=RunKind.manual,
                            state=JobState.succeeded,
                            created_at=now - datetime.timedelta(minutes=idx),
                        ),
                    ]
                )

                project = ForgeProject(name=f"Project {idx}", graph=EMPTY)
                session.add(project)
                await session.flush()
                session.add_all(
                    [
                        ForgeRun(
                            project_id=project.id,
                            project_name=project.name,
                            best_psnr=25.0 + idx,
                            state=JobState.succeeded,
                        ),
                        ForgeRun(
                            project_id=project.id,
                            project_name=project.name,
                            best_psnr=30.0 + idx,
                            state=JobState.succeeded,
                        ),
                    ]
                )
            await session.commit()

        with TestClient(app) as client:
            select_queries.clear()
            flows_resp = client.get("/api/flows")
            assert flows_resp.status_code == 200
            flows_selects = len(select_queries)
            assert flows_selects <= 2
            flows_data = flows_resp.json()
            assert len(flows_data) == 5
            assert all(item["last_run"]["state"] == "succeeded" for item in flows_data)

            select_queries.clear()
            proj_resp = client.get("/api/forge/projects")
            assert proj_resp.status_code == 200
            proj_selects = len(select_queries)
            assert proj_selects <= 2
            proj_data = proj_resp.json()
            assert len(proj_data) == 5
            assert all(item["runs"] == 2 for item in proj_data)
            assert sorted(item["best_psnr"] for item in proj_data) == [30.0, 31.0, 32.0, 33.0, 34.0]
    finally:
        await engine.dispose()


async def test_forge_templates_cached(monkeypatch: Any) -> None:
    """GET /api/forge/templates caches template analysis across calls."""
    forge_route._cached_templates.cache_clear()
    calls = 0
    orig_analyze = forge_route.analyze

    def _counting_analyze(graph: Any) -> Any:
        nonlocal calls
        calls += 1
        return orig_analyze(graph)

    monkeypatch.setattr(forge_route, "analyze", _counting_analyze)
    try:
        first = await forge_route.forge_templates()
        second = await forge_route.forge_templates()
        assert len(first) == len(TEMPLATES)
        assert len(second) == len(TEMPLATES)
        assert calls == len(TEMPLATES)
    finally:
        forge_route._cached_templates.cache_clear()


async def test_import_onnx_cleans_staged_file_and_dir_on_enqueue_failure(
    tmp_path: Path, monkeypatch: Any
) -> None:
    """Failed scheduler enqueue after ONNX upload must unlink staged file and remove staging folder."""
    engine, sm = await _sqlite_sm(tmp_path)
    data_dir = tmp_path / "data"
    app = FastAPI()
    register_error_handlers(app)
    app.include_router(models_route.router, prefix="/api")

    settings = Settings(data_dir=data_dir)
    scheduler = JobScheduler(sm)

    async def _failing_enqueue(*_args: Any, **_kwargs: Any) -> Any:
        raise RuntimeError("enqueue failed")

    async def _override_session() -> Any:
        async with sm() as session:
            yield session

    monkeypatch.setattr(scheduler, "enqueue", _failing_enqueue)
    monkeypatch.setattr(models_route, "get_store", lambda: MediaStore(data_dir))
    monkeypatch.setattr(ai_registry, "get_settings", lambda: settings)
    app.dependency_overrides[get_session] = _override_session
    app.dependency_overrides[settings_dep] = lambda: settings
    app.dependency_overrides[scheduler_dep] = lambda: scheduler

    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            resp = client.post("/api/models/onnx?filename=test_sr.onnx", content=b"onnx-payload")
        assert resp.status_code == 500
        tmp_dir = data_dir / "tmp"
        models_dir = data_dir / "models"
        assert not tmp_dir.exists() or list(tmp_dir.iterdir()) == []
        assert not models_dir.exists() or list(models_dir.iterdir()) == []
    finally:
        await engine.dispose()


async def test_scheduler_stop_triggers_cancel_callbacks(tmp_path: Path) -> None:
    """JobScheduler.stop() invokes active jobs' registered cancel callbacks before stopping."""
    engine, sm = await _sqlite_sm(tmp_path)
    scheduler = JobScheduler(sm)
    started = asyncio.Event()
    cb_fired = asyncio.Event()

    async def _handler(ctx: JobContext) -> dict[str, Any]:
        ctx.register_cancel_callback(cb_fired.set)
        started.set()
        try:
            await asyncio.sleep(60)
        except asyncio.CancelledError:
            raise
        return {}

    scheduler.register("test.slow", _handler, queue="cpu")
    try:
        await scheduler.start()
        async with sm() as session:
            await scheduler.enqueue(session, kind="test.slow", title="slow job", params={})
            await session.commit()
        await asyncio.wait_for(started.wait(), timeout=5.0)
        await scheduler.stop()
        assert cb_fired.is_set()
    finally:
        await engine.dispose()


async def test_updates_check_handles_concurrent_cache_insert(tmp_path: Path, monkeypatch: Any) -> None:
    """updates.service.check recovers cleanly if another caller inserts CACHE_KEY concurrently."""
    engine, sm = await _sqlite_sm(tmp_path)
    settings = Settings(data_dir=tmp_path / "data")

    async def _fake_fetch(_settings: Settings, _etag: str | None) -> tuple[int, list[dict[str, Any]], str]:
        return 200, [], '"etag-new"'

    monkeypatch.setattr(updates_service, "_fetch", _fake_fetch)

    try:
        async with sm() as session:
            session.add(AppSetting(key=updates_service.CACHE_KEY, value={}))
            await session.commit()

        async with sm() as session:
            orig_get = session.get
            first_cache_miss_simulated = False

            async def _racy_get(entity: Any, ident: Any, *args: Any, **kwargs: Any) -> Any:
                nonlocal first_cache_miss_simulated
                if (
                    not first_cache_miss_simulated
                    and entity is AppSetting
                    and ident == updates_service.CACHE_KEY
                ):
                    first_cache_miss_simulated = True
                    return None
                return await orig_get(entity, ident, *args, **kwargs)

            object.__setattr__(session, "get", _racy_get)
            res = await updates_service.check(session, settings, force=True)
            await session.commit()

        assert first_cache_miss_simulated is True
        assert res["checked_at"] is not None

        async with sm() as session:
            row = await session.get(AppSetting, updates_service.CACHE_KEY)
            assert row is not None
            assert row.value["etag"] == '"etag-new"'
    finally:
        await engine.dispose()
