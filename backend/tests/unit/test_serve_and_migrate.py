import asyncio
import datetime
import uuid
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from siqe.api.app import create_app
from siqe.core.config import get_settings
from siqe.db.models import (
    AiModel,
    ApiKey,
    AppSetting,
    Flow,
    FlowRun,
    FlowRunItem,
    ForgeDataset,
    ForgeMetric,
    ForgeProject,
    ForgeRun,
    ItemState,
    Job,
    JobState,
    ModelStatus,
    RunKind,
)
from siqe.db.pg_to_sqlite import migrate_database
from siqe.db.session import create_engine_for_url, dispose_engine, init_sqlite_schema


async def test_migrate_database_copies_user_state_with_foreign_keys(tmp_path: Path) -> None:
    src_url = f"sqlite+aiosqlite:///{tmp_path / 'src.db'}"
    dst_url = f"sqlite+aiosqlite:///{tmp_path / 'dst.db'}"
    src_engine = create_engine_for_url(src_url)
    await init_sqlite_schema(src_engine)
    sm = async_sessionmaker(src_engine, expire_on_commit=False)

    try:
        async with sm() as session:
            dangling_job = Job(id=uuid.uuid4(), kind="forge.train", title="old")
            session.add(dangling_job)
            await session.flush()

            key = ApiKey(id=uuid.uuid4(), name="dev", prefix="siqe_1234", hash="x" * 64, scopes=["run"])
            setting = AppSetting(key="ui", value={"theme": "dark"})
            model = AiModel(
                id="realesrgan-x4plus",
                status=ModelStatus.installed,
                job_id=dangling_job.id,
                installed_at=datetime.datetime.now(datetime.UTC),
            )
            flow = Flow(id=uuid.uuid4(), name="Upscale", document={"nodes": [], "edges": []})
            project = ForgeProject(id=uuid.uuid4(), name="MyNet", graph={"nodes": []})
            dataset = ForgeDataset(
                id=uuid.uuid4(), name="DS1", state=JobState.succeeded, job_id=dangling_job.id
            )
            run = ForgeRun(
                id=uuid.uuid4(),
                project_id=project.id,
                project_name="MyNet",
                dataset_id=dataset.id,
                job_id=dangling_job.id,
                state=JobState.succeeded,
            )
            metric = ForgeMetric(run_id=run.id, step=10, kind="train", loss=0.05)
            frun = FlowRun(
                id=uuid.uuid4(),
                flow_id=flow.id,
                flow_name="Upscale",
                kind=RunKind.manual,
                job_id=dangling_job.id,
                state=JobState.succeeded,
            )
            session.add_all([key, setting, model, flow, project, dataset, run, frun])
            await session.flush()
            fitem = FlowRunItem(run_id=frun.id, position=0, name="a.png", state=ItemState.done)
            session.add_all([metric, fitem])
            await session.commit()
    finally:
        await src_engine.dispose()

    counts = await migrate_database(src_url, dst_url)
    assert counts["api_keys"] == 1
    assert counts["ai_models"] == 1
    assert counts["flows"] == 1
    assert counts["forge_runs"] == 1
    assert counts["forge_metrics"] == 1
    assert counts["flow_run_items"] == 1

    # Idempotent repeat run should not duplicate metrics or crash on PKs
    await migrate_database(src_url, dst_url)

    dst_engine = create_engine_for_url(dst_url)
    try:
        dst_sm = async_sessionmaker(dst_engine, expire_on_commit=False)
        async with dst_sm() as session:
            migrated_run = (await session.execute(select(ForgeRun))).scalar_one()
            assert migrated_run.job_id is None
            metrics = list((await session.execute(select(ForgeMetric))).scalars())
            assert len(metrics) == 1
    finally:
        await dst_engine.dispose()


def test_spa_static_serving_csp_and_health_ready(tmp_path: Path, monkeypatch: object) -> None:
    web_dir = tmp_path / "web"
    (web_dir / "assets").mkdir(parents=True)
    (web_dir / "index.html").write_text("<!doctype html><html><body>SIQE</body></html>")
    (web_dir / "assets" / "app.js").write_text("console.log('ok');")

    monkeypatch.setenv("SIQE_DATA_DIR", str(tmp_path / "data"))  # type: ignore[attr-defined]
    monkeypatch.setenv("SIQE_STATIC_DIR", str(web_dir))  # type: ignore[attr-defined]
    monkeypatch.setenv("SIQE_DATABASE_URL", "")  # type: ignore[attr-defined]
    get_settings.cache_clear()
    try:
        app = create_app()
        with TestClient(app) as client:
            health = client.get("/api/health/ready")
            assert health.status_code == 200
            assert health.json()["checks"] == {"database": True, "scheduler": True, "events": True}

            sys_res = client.get("/api/system")
            assert sys_res.status_code == 200
            assert sys_res.json()["services"]["temporal"] is True

            spa = client.get("/forge")
            assert spa.status_code == 200
            assert "SIQE" in spa.text
            assert "Content-Security-Policy" in spa.headers
            assert spa.headers.get("X-Frame-Options") == "DENY"
            assert spa.headers.get("Cache-Control") == "no-cache"

            asset = client.get("/assets/app.js")
            assert asset.status_code == 200
            assert "immutable" in asset.headers.get("Cache-Control", "")

            missing_api = client.get("/api/does-not-exist")
            assert missing_api.status_code == 404
            assert missing_api.json()["code"] == "request.not_found"
    finally:
        asyncio.run(dispose_engine())
        get_settings.cache_clear()
