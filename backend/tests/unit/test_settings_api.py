import asyncio
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from siqe.api.app import create_app
from siqe.core.config import get_settings
from siqe.db.session import dispose_engine


def test_settings_api_get_patch_and_restart_flag(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SIQE_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("SIQE_DATABASE_URL", "")
    monkeypatch.setenv("SIQE_API_AUTH", "off")
    get_settings.cache_clear()
    try:
        app = create_app()
        with TestClient(app) as client:
            res = client.get("/api/settings")
            assert res.status_code == 200
            body = res.json()
            assert body["pending_restart"] is False
            by_key = {item["key"]: item for item in body["items"]}
            assert by_key["gpu_idle_exit_minutes"]["value"] == 10.0
            assert by_key["gpu_idle_exit_minutes"]["needs_restart"] is False
            assert by_key["warm_model_pool_size"]["needs_restart"] is True

            # Live update (needs_restart=False) updates runtime settings and GPU worker timeout
            patch_live = client.patch(
                "/api/settings",
                json={"values": {"gpu_idle_exit_minutes": 5.0, "flow_concurrency": 6}},
            )
            assert patch_live.status_code == 200
            live_body = patch_live.json()
            assert live_body["pending_restart"] is False
            live_by_key = {item["key"]: item for item in live_body["items"]}
            assert live_by_key["gpu_idle_exit_minutes"]["value"] == 5.0
            assert live_by_key["flow_concurrency"]["value"] == 6
            assert app.state.settings.flow_concurrency == 6
            assert app.state.gpu._idle_exit_seconds == 300.0

            # Restart-required setting flags pending_restart=True
            patch_restart = client.patch(
                "/api/settings",
                json={"values": {"warm_model_pool_size": 4}},
            )
            assert patch_restart.status_code == 200
            restart_body = patch_restart.json()
            assert restart_body["pending_restart"] is True
            restart_by_key = {item["key"]: item for item in restart_body["items"]}
            assert restart_by_key["warm_model_pool_size"]["value"] == 4
            assert restart_by_key["warm_model_pool_size"]["pending_restart"] is True

            # Validation errors
            bad_range = client.patch(
                "/api/settings",
                json={"values": {"warm_model_pool_size": 99}},
            )
            assert bad_range.status_code == 422
            assert bad_range.json()["code"] == "settings.invalid"

            bad_type = client.patch(
                "/api/settings",
                json={"values": {"warm_model_pool_size": 2.5}},
            )
            assert bad_type.status_code == 422
            assert bad_type.json()["code"] == "settings.invalid"

            bad_key = client.patch(
                "/api/settings",
                json={"values": {"nonexistent_setting": 1}},
            )
            assert bad_key.status_code == 422
            assert bad_key.json()["code"] == "settings.invalid"

        # New app instance loads persisted overrides cleanly on startup (clearing pending_restart)
        get_settings.cache_clear()
        app2 = create_app()
        with TestClient(app2) as client2:
            res2 = client2.get("/api/settings")
            assert res2.status_code == 200
            body2 = res2.json()
            assert body2["pending_restart"] is False
            by_key2 = {item["key"]: item for item in body2["items"]}
            assert by_key2["warm_model_pool_size"]["value"] == 4
            assert by_key2["flow_concurrency"]["value"] == 6
    finally:
        asyncio.run(dispose_engine())
        get_settings.cache_clear()
