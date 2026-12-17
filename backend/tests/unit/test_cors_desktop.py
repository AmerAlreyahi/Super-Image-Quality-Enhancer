"""Regression test ensuring Tauri desktop WebView origins pass CORS without opening arbitrary web origins."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from siqe.api.app import create_app
from siqe.core.config import get_settings


@pytest.fixture
def desktop_cors_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("SIQE_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("SIQE_OUTPUT_DIR", str(tmp_path / "output"))
    monkeypatch.setenv("SIQE_ENVIRONMENT", "test")
    monkeypatch.setenv("SIQE_API_AUTH", "off")
    get_settings.cache_clear()
    try:
        with TestClient(create_app()) as client:
            yield client
    finally:
        get_settings.cache_clear()


@pytest.mark.parametrize(
    "origin",
    ["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"],
)
def test_tauri_origins_receive_cors_headers(desktop_cors_client: TestClient, origin: str) -> None:
    resp = desktop_cors_client.get("/api/system", headers={"Origin": origin})
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == origin

    preflight = desktop_cors_client.options(
        "/api/ai/plan",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Authorization,Content-Type",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers.get("access-control-allow-origin") == origin


def test_arbitrary_web_origins_are_not_allowed_cors(desktop_cors_client: TestClient) -> None:
    resp = desktop_cors_client.get("/api/system", headers={"Origin": "https://evil.example"})
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") is None
