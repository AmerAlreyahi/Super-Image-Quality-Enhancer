import asyncio
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from siqe.activities.models import _ModelProgressReporter
from siqe.ai.manifest import MODELS
from siqe.auth.keys import create_key
from siqe.core.config import get_settings
from siqe.db.models import AiModel, JobEvent, ModelStatus
from siqe.db.session import dispose_engine, session_scope
from siqe.events.bus import get_local_hub
from siqe.jobs.records import create_job


def test_jobs_origin_asset_filter_and_events_endpoint(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SIQE_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("SIQE_DATABASE_URL", "")
    monkeypatch.setenv("SIQE_API_AUTH", "off")
    get_settings.cache_clear()
    try:
        from siqe.api.app import create_app

        app = create_app()
        with TestClient(app) as client:

            async def _seed() -> tuple[str, str, str]:
                async with session_scope() as session:
                    key, _ = await create_key(session, "PhotoClient")
                    target_asset = str(uuid.uuid4())
                    other_asset = str(uuid.uuid4())
                    j1 = await create_job(
                        session,
                        kind="ai.run",
                        title="Enhance A",
                        params={"asset_id": target_asset},
                    )
                    await create_job(
                        session,
                        kind="ai.run",
                        title="Enhance B",
                        params={"asset_id": other_asset},
                    )
                    j3 = await create_job(
                        session,
                        kind="v1.ai",
                        title="Client Enhance",
                        params={},
                        key_id=key.id,
                    )
                    session.add(JobEvent(job_id=j1.id, event="checkpoint", detail={"tile": 1, "total": 4}))
                    await session.commit()
                    return str(j1.id), target_asset, str(j3.id)

            j1_id, target_asset, j3_id = asyncio.run(_seed())

            all_res = client.get("/api/jobs")
            assert all_res.status_code == 200
            by_id = {j["id"]: j for j in all_res.json()}
            assert by_id[j1_id]["origin"] == "Enhance"
            assert by_id[j3_id]["origin"] == "PhotoClient"

            filtered = client.get(f"/api/jobs?asset_id={target_asset}")
            assert filtered.status_code == 200
            filtered_jobs = filtered.json()
            assert len(filtered_jobs) == 1
            assert filtered_jobs[0]["id"] == j1_id

            one = client.get(f"/api/jobs/{j3_id}")
            assert one.status_code == 200
            assert one.json()["origin"] == "PhotoClient"

            events_res = client.get(f"/api/jobs/{j1_id}/events")
            assert events_res.status_code == 200
            events = events_res.json()
            assert [e["event"] for e in events] == ["queued", "checkpoint"]
            assert events[1]["detail"] == {"tile": 1, "total": 4}
    finally:
        asyncio.run(dispose_engine())
        get_settings.cache_clear()


def test_model_progress_reporter_emits_model_updated_sse(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SIQE_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("SIQE_DATABASE_URL", "")
    monkeypatch.setenv("SIQE_API_AUTH", "off")
    get_settings.cache_clear()
    try:
        from siqe.api.app import create_app

        app = create_app()
        spec = MODELS[0]
        with TestClient(app):

            async def _exercise() -> dict[str, object]:
                hub = get_local_hub()
                assert hub is not None
                queue = hub.subscribe()
                try:
                    async with session_scope() as session:
                        job = await create_job(
                            session,
                            kind="model.install",
                            title=f"Download {spec.name}",
                            params={"model_id": spec.id},
                        )
                        session.add(
                            AiModel(
                                id=spec.id,
                                status=ModelStatus.downloading,
                                job_id=job.id,
                                bytes_done=0,
                                bytes_total=1000,
                            )
                        )
                        await session.commit()
                        job_id = str(job.id)

                    reporter = _ModelProgressReporter(job_id, spec)
                    await reporter.report(
                        0.5,
                        "500 KB",
                        force=True,
                        details={"bytes_done": 500, "bytes_total": 1000},
                    )

                    seen: list[dict[str, object]] = []
                    while not queue.empty():
                        seen.append(queue.get_nowait())
                    model_events = [e for e in seen if e.get("type") == "model.updated"]
                    assert model_events
                    data = model_events[-1]["data"]
                    assert isinstance(data, dict)
                    return data
                finally:
                    hub.unsubscribe(queue)

            payload = asyncio.run(_exercise())
            assert payload["id"] == spec.id
            assert payload["bytes_done"] == 500
            assert payload["bytes_total"] == 1000
    finally:
        asyncio.run(dispose_engine())
        get_settings.cache_clear()
