import asyncio
import json
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from siqe.api.app import create_app
from siqe.auth.keys import create_key, validate_webhook_url
from siqe.core.config import get_settings
from siqe.core.errors import AppError
from siqe.db.session import create_engine_for_url, dispose_engine, init_sqlite_schema
from siqe.jobs.records import create_job
from siqe.jobs.webhooks import deliver_job_webhook, sign_webhook


def test_webhook_url_validation_and_hmac_signature() -> None:
    assert validate_webhook_url(None) is None
    assert validate_webhook_url("   ") is None
    assert validate_webhook_url("https://example.com/hooks/siqe") == "https://example.com/hooks/siqe"
    assert validate_webhook_url("http://127.0.0.1:9000/done") == "http://127.0.0.1:9000/done"

    for bad in ("ftp://example.com/hook", "not-a-url", "https://", "https://example.com/" + "a" * 490):
        with pytest.raises(AppError) as exc_info:
            validate_webhook_url(bad)
        assert exc_info.value.code == "auth.invalid_webhook_url"

    sig = sign_webhook("abc123hash", b'{"event":"job.finished"}')
    assert sig.startswith("sha256=")
    assert len(sig) == len("sha256=") + 64
    assert sig == sign_webhook("abc123hash", b'{"event":"job.finished"}')
    assert sig != sign_webhook("otherhash", b'{"event":"job.finished"}')


def test_keys_api_scopes_and_webhook_patch(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SIQE_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("SIQE_DATABASE_URL", "")
    monkeypatch.setenv("SIQE_API_AUTH", "off")
    get_settings.cache_clear()
    try:
        app = create_app()
        with TestClient(app) as client:
            created = client.post(
                "/api/keys",
                json={
                    "name": "External Photo App",
                    "scopes": ["run", "embed"],
                    "webhook_url": "https://client.local/siqe-done",
                },
            )
            assert created.status_code == 201
            payload = created.json()
            key_id = payload["id"]
            assert payload["scopes"] == ["run", "embed"]
            assert payload["webhook_url"] == "https://client.local/siqe-done"
            assert payload["secret"].startswith("siqe_")

            patched = client.patch(
                f"/api/keys/{key_id}",
                json={"name": "Photo App 2", "webhook_url": ""},
            )
            assert patched.status_code == 200
            patched_body = patched.json()
            assert patched_body["name"] == "Photo App 2"
            assert patched_body["webhook_url"] is None
            assert patched_body["scopes"] == ["run", "embed"]

            bad_hook = client.patch(
                f"/api/keys/{key_id}",
                json={"webhook_url": "javascript:alert(1)"},
            )
            assert bad_hook.status_code == 422
            assert bad_hook.json()["code"] == "auth.invalid_webhook_url"

            revoked = client.delete(f"/api/keys/{key_id}")
            assert revoked.status_code == 204
            patch_revoked = client.patch(f"/api/keys/{key_id}", json={"name": "Should Fail"})
            assert patch_revoked.status_code == 409
    finally:
        asyncio.run(dispose_engine())
        get_settings.cache_clear()


async def test_deliver_job_webhook_signs_payload(tmp_path: Path) -> None:
    db_url = f"sqlite+aiosqlite:///{tmp_path / 'webhooks.db'}"
    engine = create_engine_for_url(db_url)
    await init_sqlite_schema(engine)
    sm = async_sessionmaker(engine, expire_on_commit=False)

    received: list[tuple[str, dict[str, str], bytes]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        received.append((str(request.url), dict(request.headers), request.content))
        return httpx.Response(200, json={"ok": True})

    try:
        async with sm() as session:
            key, _ = await create_key(
                session,
                "CallerApp",
                scopes=["run"],
                webhook_url="https://hooks.example.test/job",
            )
            job = await create_job(
                session,
                kind="v1.ai",
                title="Test job",
                params={},
                key_id=key.id,
            )
            await session.commit()
            key_hash = key.hash
            job_id = job.id

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            ok = await deliver_job_webhook(sm, job_id, client=client)

        assert ok is True
        assert len(received) == 1
        url, headers, body = received[0]
        assert url == "https://hooks.example.test/job"
        assert headers["x-siqe-event"] == "job.finished"
        assert headers["x-siqe-signature"] == sign_webhook(key_hash, body)
        decoded = json.loads(body.decode("utf-8"))
        assert decoded["event"] == "job.finished"
        assert decoded["job"]["id"] == str(job_id)
    finally:
        await engine.dispose()
