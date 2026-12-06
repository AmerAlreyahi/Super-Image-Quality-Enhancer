"""Contract tests exercising every /api/v1/ endpoint with in-memory fakes (no Docker/DB needed)."""

import base64
import hashlib
import io
import uuid
from datetime import timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient
from PIL import Image

from siqe.api.deps import events_dep, settings_dep, temporal_dep
from siqe.api.v1 import router as v1_router_mod
from siqe.api.v1.router import _sse_format
from siqe.auth import middleware
from siqe.auth.keys import KeyCheck
from siqe.core.config import Settings
from siqe.core.errors import register_error_handlers
from siqe.db.base import utcnow
from siqe.db.models import AiModel, Job, JobState, ModelStatus, V1Idempotency, V1Input
from siqe.db.session import get_session
from siqe.events.bus import EventHub
from siqe.storage.store import MediaStore
from siqe.storage.v1 import v1_output_dir


class _FakeScalarResult:
    def __init__(self, items: list[Any]) -> None:
        self._items = items

    def scalars(self) -> list[Any]:
        return self._items

    def scalar_one_or_none(self) -> Any:
        return self._items[0] if self._items else None

    def scalar_one(self) -> Any:
        return self._items[0]


class _FakeSession:
    def __init__(self) -> None:
        self.inputs: dict[str, V1Input] = {}
        self.jobs: dict[uuid.UUID, Job] = {}
        self.idem: dict[str, V1Idempotency] = {}
        self.models: dict[str, AiModel] = {
            "isnet-general": AiModel(
                id="isnet-general",
                status=ModelStatus.installed,
                calibration={},
            ),
            "realesrgan-x4plus": AiModel(
                id="realesrgan-x4plus",
                status=ModelStatus.installed,
                calibration={},
            ),
        }

    def add(self, obj: Any) -> None:
        if isinstance(obj, V1Input):
            self.inputs[obj.sha256] = obj
        elif isinstance(obj, Job):
            if obj.id is None:
                obj.id = uuid.uuid4()
            self.jobs[obj.id] = obj
        elif isinstance(obj, V1Idempotency):
            self.idem[obj.key] = obj

    async def flush(self) -> None:
        for obj in list(self.jobs.values()):
            if obj.id is None:
                obj.id = uuid.uuid4()

    async def commit(self) -> None:
        await self.flush()

    async def delete(self, obj: Any) -> None:
        if isinstance(obj, Job):
            self.jobs.pop(obj.id, None)
        elif isinstance(obj, V1Idempotency):
            self.idem.pop(obj.key, None)

    async def execute(self, stmt: Any) -> _FakeScalarResult:
        sql = str(stmt)
        params = stmt.compile().params
        if "select count(" in sql.lower() and "FROM jobs" in sql:
            active = sum(1 for j in self.jobs.values() if j.state in (JobState.queued, JobState.running))
            return _FakeScalarResult([active])
        if "FROM v1_inputs" in sql:
            sha = next(iter(params.values()), None)
            row = self.inputs.get(str(sha))
            return _FakeScalarResult([row] if row is not None else [])
        if "FROM v1_idempotency" in sql:
            key = next(iter(params.values()), None)
            row = self.idem.get(str(key))
            return _FakeScalarResult([row] if row is not None else [])
        if "FROM jobs" in sql:
            if "jobs.id =" in sql:
                jid = next(iter(params.values()), None)
                job = self.jobs.get(jid) if isinstance(jid, uuid.UUID) else None
                return _FakeScalarResult([job] if job is not None else [])
            jobs = sorted(
                (j for j in self.jobs.values() if j.kind.startswith("v1.")),
                key=lambda j: j.created_at or utcnow(),
                reverse=True,
            )
            if "jobs.client_ref =" in sql:
                ref = params.get("client_ref_1")
                jobs = [j for j in jobs if j.client_ref == ref]
            return _FakeScalarResult(jobs)
        if "FROM ai_models" in sql:
            if "ai_models.id =" in sql:
                mid = next(iter(params.values()), None)
                m = self.models.get(str(mid))
                return _FakeScalarResult([m] if m is not None else [])
            return _FakeScalarResult(list(self.models.values()))
        if "FROM worker_heartbeats" in sql:
            return _FakeScalarResult([])
        return _FakeScalarResult([])


class _FakeHandle:
    def __init__(self) -> None:
        self.cancelled = False

    async def cancel(self) -> None:
        self.cancelled = True


class _FakeTemporalClient:
    def __init__(self) -> None:
        self.started: list[str] = []
        self.handles: dict[str, _FakeHandle] = {}

    async def start_workflow(self, _wf: Any, *, id: str, **_kwargs: Any) -> None:
        self.started.append(id)
        self.handles[id] = _FakeHandle()

    def get_workflow_handle(self, wid: str) -> _FakeHandle:
        return self.handles.setdefault(wid, _FakeHandle())


class _FakeTemporalGateway:
    def __init__(self) -> None:
        self.fake = _FakeTemporalClient()

    async def client(self) -> _FakeTemporalClient:
        return self.fake


def _png_bytes(width: int = 32, height: int = 24) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), (40, 120, 200)).save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def v1_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[TestClient, _FakeSession, Settings]:
    db = _FakeSession()
    settings = Settings(_env_file=None, data_dir=tmp_path, api_auth="keys")
    store = MediaStore(tmp_path)
    hub = EventHub("postgresql://unused")
    temporal = _FakeTemporalGateway()

    run_key = "siqe_" + "r" * 43
    full_key = "siqe_" + "a" * 43
    run_id = uuid.uuid4()
    full_id = uuid.uuid4()

    async def fake_check(_session: Any, secret: str) -> KeyCheck | None:
        if secret == run_key:
            return KeyCheck(run_id, "lucidra-run", frozenset({"run"}))
        if secret == full_key:
            return KeyCheck(full_id, "lucidra-full", frozenset({"run", "embed", "admin"}))
        return None

    class FakeScope:
        async def __aenter__(self) -> _FakeSession:
            return db

        async def __aexit__(self, *_: object) -> None:
            return None

    monkeypatch.setattr(middleware, "check", fake_check)
    monkeypatch.setattr(middleware, "session_scope", FakeScope)
    monkeypatch.setattr(v1_router_mod, "get_store", lambda: store)
    monkeypatch.setattr(v1_router_mod, "detector_ready", lambda: False)

    async def fake_require_installed(_session: Any, spec: Any) -> AiModel:
        return db.models[spec.id]

    monkeypatch.setattr(v1_router_mod, "require_installed", fake_require_installed)
    monkeypatch.setattr("siqe.jobs.service.publish", lambda *_a, **_kw: _noop())
    monkeypatch.setattr("siqe.jobs.start.publish", lambda *_a, **_kw: _noop())
    monkeypatch.setattr("siqe.jobs.service.start_workflow", _fake_start_workflow(temporal))

    monkeypatch.setattr(v1_router_mod.embedder, "installed", lambda: True)
    monkeypatch.setattr(
        v1_router_mod.embedder,
        "encode_text",
        lambda texts: np.tile(np.array([[0.6, 0.8] + [0.0] * 510], dtype=np.float32), (len(texts), 1)),
    )
    monkeypatch.setattr(
        v1_router_mod.embedder,
        "encode_images",
        lambda imgs: np.tile(np.array([[1.0, 0.0] + [0.0] * 510], dtype=np.float32), (len(imgs), 1)),
    )
    monkeypatch.setattr(
        v1_router_mod.embedder,
        "tags_with_scores",
        lambda vecs: [[("beach", 0.31), ("sunset", 0.27)] for _ in vecs],
    )
    monkeypatch.setattr(
        v1_router_mod.embedder,
        "text_bias",
        lambda: np.zeros(512, dtype=np.float32),
    )

    app = FastAPI()
    register_error_handlers(app)
    api = APIRouter(prefix="/api")
    api.include_router(v1_router_mod.router)
    app.include_router(api)
    app.add_middleware(middleware.ApiKeyAuth, enabled=True)

    async def override_session() -> Any:
        yield db

    app.dependency_overrides[get_session] = override_session
    app.dependency_overrides[settings_dep] = lambda: settings
    app.dependency_overrides[temporal_dep] = lambda: temporal
    app.dependency_overrides[events_dep] = lambda: hub

    client = TestClient(app)
    client.headers["Authorization"] = f"Bearer {full_key}"
    return client, db, settings


async def _noop() -> None:
    return None


def _fake_start_workflow(temporal: _FakeTemporalGateway) -> Any:
    async def _start(session: Any, _temporal: Any, job: Job, _wf: Any, _args: Any) -> None:
        await temporal.fake.start_workflow(_wf, id=job.workflow_id or f"job-{job.id}")
        await session.commit()

    return _start


def test_v1_health_and_capabilities_etag(v1_env: tuple[TestClient, _FakeSession, Settings]) -> None:
    client, _, _ = v1_env
    anon = TestClient(client.app)
    h = anon.get("/api/v1/health")
    assert h.status_code == 200 and h.json() == {"status": "ok", "api": "v1"}
    assert anon.get("/api/v1/capabilities").status_code == 401

    caps = client.get("/api/v1/capabilities")
    assert caps.status_code == 200
    body = caps.json()
    assert body["server"]["api_versions"] == ["v1"]
    assert body["events"] == {"sse": True}
    assert body["analyze"] == ["tags"]
    etag = caps.headers["ETag"]
    assert client.get("/api/v1/capabilities", headers={"If-None-Match": etag}).status_code == 304


def test_v1_inputs_jobs_idempotency_outputs_and_cancel(
    v1_env: tuple[TestClient, _FakeSession, Settings],
) -> None:
    client, db, settings = v1_env
    png = _png_bytes(32, 24)
    sha = hashlib.sha256(png).hexdigest()
    input_id = f"sha256:{sha}"

    assert client.head(f"/api/v1/inputs/{input_id}").status_code == 404
    bad_put = client.put(f"/api/v1/inputs/sha256:{'0' * 64}", content=png)
    assert bad_put.status_code == 422 and bad_put.json()["code"] == "input.hash_mismatch"

    put = client.put(f"/api/v1/inputs/{input_id}", content=png)
    assert put.status_code == 201
    assert put.json()["width"] == 32 and put.json()["height"] == 24
    assert client.head(f"/api/v1/inputs/{input_id}").status_code == 200

    dry = client.post(
        "/api/v1/jobs",
        json={"task": "background", "model": "isnet-general", "input": {"id": input_id}, "dry_run": True},
    )
    assert dry.status_code == 200 and dry.json()["state"] == "dry_run"
    assert dry.json()["plan"]["output_width"] == 32

    job_body = {
        "task": "background",
        "model": "isnet-general",
        "input": {"id": input_id},
        "priority": "interactive",
        "client": {"name": "lucidra", "ref": "asset:1"},
    }
    created = client.post("/api/v1/jobs", json=job_body, headers={"Idempotency-Key": "k-1"})
    assert created.status_code == 202
    jid = created.json()["id"]
    assert created.headers["Location"] == f"/api/v1/jobs/{jid}"

    replay = client.post("/api/v1/jobs", json=job_body, headers={"Idempotency-Key": "k-1"})
    assert replay.status_code == 200 and replay.json()["id"] == jid

    conflict = client.post(
        "/api/v1/jobs",
        json={**job_body, "priority": "batch"},
        headers={"Idempotency-Key": "k-1"},
    )
    assert conflict.status_code == 409 and conflict.json()["code"] == "idempotency.mismatch"

    listed = client.get("/api/v1/jobs", params={"client_ref": "asset:1"})
    assert listed.status_code == 200 and [j["id"] for j in listed.json()["jobs"]] == [jid]

    fetched = client.get(f"/api/v1/jobs/{jid}")
    assert fetched.status_code == 200 and "Retry-After" in fetched.headers

    # Simulate output written by worker and test Range downloads.
    out_dir = v1_output_dir(settings.data_dir, jid)
    out_dir.mkdir(parents=True)
    out_file = out_dir / "result.png"
    out_file.write_bytes(png)
    job_row = db.jobs[uuid.UUID(jid)]
    job_row.state = JobState.succeeded
    job_row.finished_at = utcnow() + timedelta(seconds=1)
    job_row.result = {
        "outputs": [
            {
                "name": "result.png",
                "media_type": "image/png",
                "bytes": len(png),
                "sha256": input_id,
                "width": 32,
                "height": 24,
            }
        ],
        "provenance": {"task": "background", "model": "isnet-general"},
    }

    full_dl = client.get(f"/api/v1/jobs/{jid}/outputs/result.png")
    assert full_dl.status_code == 200 and full_dl.content == png
    part_dl = client.get(f"/api/v1/jobs/{jid}/outputs/result.png", headers={"Range": "bytes=0-7"})
    assert part_dl.status_code == 206 and part_dl.content == png[:8]
    assert part_dl.headers["Content-Range"] == f"bytes 0-7/{len(png)}"

    # Cancelling finished job returns 200; deleting returns 204 and cleans outputs.
    assert client.post(f"/api/v1/jobs/{jid}/cancel").status_code == 200
    assert client.delete(f"/api/v1/jobs/{jid}").status_code == 204
    assert not out_file.exists()


def test_v1_embeddings_analyze_scopes_and_sse_helpers(
    v1_env: tuple[TestClient, _FakeSession, Settings],
) -> None:
    client, _, _ = v1_env
    run_headers = {"Authorization": f"Bearer siqe_{'r' * 43}"}
    denied = client.post("/api/v1/embeddings/text", json={"texts": ["cat"]}, headers=run_headers)
    assert denied.status_code == 403 and denied.json()["code"] == "auth.scope"

    t_f32 = client.post("/api/v1/embeddings/text", json={"texts": ["lake"], "encoding": "f32"})
    assert t_f32.status_code == 200 and t_f32.json()["dims"] == 512
    assert len(t_f32.json()["items"][0]["vector"]) == 512

    t_b64 = client.post("/api/v1/embeddings/text", json={"texts": ["lake"], "encoding": "f16-b64"})
    assert t_b64.status_code == 200
    raw = base64.b64decode(t_b64.json()["items"][0]["vector"])
    assert len(raw) == 512 * 2

    info = client.get("/api/v1/embeddings/models/clip-vit-b32")
    assert info.status_code == 200 and len(info.json()["text_bias"]) == 512

    png = _png_bytes(64, 64)
    img_res = client.post(
        "/api/v1/embeddings/image",
        files=[
            ("files", ("good.png", png, "image/png")),
            ("files", ("bad.png", b"not-an-image", "image/png")),
        ],
    )
    assert img_res.status_code == 200
    items = img_res.json()["items"]
    assert items[0]["ref"] == "good.png" and len(items[0]["vector"]) == 512
    assert items[1]["ref"] == "bad.png" and items[1]["error"]["code"] == "image.unreadable"

    ana = client.post(
        "/api/v1/analyze",
        data={"want": "tags"},
        files=[("files", ("shot.png", png, "image/png"))],
    )
    assert ana.status_code == 200
    assert ana.json()["items"][0]["tags"][0]["tag"] == "beach"

    hub = EventHub("postgresql://unused")
    hub.dispatch({"type": "job.updated", "data": {"id": "j1", "state": "running", "progress": 0.5}})
    replayed = hub.replay_since(0)
    assert len(replayed) == 1 and replayed[0][0] == 1
    frame = _sse_format("job", {"id": "j1", "progress": 0.5}, event_id=1)
    assert "event: job\nid: 1\n" in frame
