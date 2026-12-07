import asyncio
import base64
import hashlib
import io
import time
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from siqe.api.app import create_app
from siqe.core.config import get_settings
from siqe.db.session import dispose_engine


def _png_bytes(width: int = 32, height: int = 24) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), (30, 140, 210)).save(buf, format="PNG")
    return buf.getvalue()


def test_s5_lucidra_end_to_end_with_fake_models(tmp_path: Path, monkeypatch: object) -> None:
    monkeypatch.setenv("SIQE_DATA_DIR", str(tmp_path / "data"))  # type: ignore[attr-defined]
    monkeypatch.setenv("SIQE_DATABASE_URL", "")  # type: ignore[attr-defined]
    monkeypatch.setenv("SIQE_FAKE_MODELS", "1")  # type: ignore[attr-defined]
    monkeypatch.setenv("SIQE_API_AUTH", "off")  # type: ignore[attr-defined]
    get_settings.cache_clear()
    try:
        app = create_app()
        with TestClient(app) as client:
            assert client.get("/api/v1/health").json() == {"status": "ok", "api": "v1"}

            caps = client.get("/api/v1/capabilities")
            assert caps.status_code == 200
            caps_body = caps.json()
            assert caps_body["analyze"] == ["tags", "faces"]
            assert all(m["installed"] for t in caps_body["tasks"] for m in t["models"])
            etag = caps.headers["ETag"]
            assert client.get("/api/v1/capabilities", headers={"If-None-Match": etag}).status_code == 304

            png = _png_bytes(24, 16)
            sha = hashlib.sha256(png).hexdigest()
            input_id = f"sha256:{sha}"
            assert client.head(f"/api/v1/inputs/{input_id}").status_code == 404
            assert client.put(f"/api/v1/inputs/{input_id}", content=png).status_code == 201
            assert client.head(f"/api/v1/inputs/{input_id}").status_code == 200

            created = client.post(
                "/api/v1/jobs",
                headers={"Idempotency-Key": "lucidra-e2e-1"},
                json={
                    "task": "upscale",
                    "model": "realesrgan-x4plus",
                    "input": {"id": input_id},
                    "output": {"format": "png", "strip_metadata": True},
                    "priority": "interactive",
                    "client": {"name": "lucidra", "version": "0.6.0", "ref": "asset:test-1"},
                },
            )
            assert created.status_code == 202
            job_id = created.json()["id"]

            # Idempotent replay
            replay = client.post(
                "/api/v1/jobs",
                headers={"Idempotency-Key": "lucidra-e2e-1"},
                json={
                    "task": "upscale",
                    "model": "realesrgan-x4plus",
                    "input": {"id": input_id},
                    "output": {"format": "png", "strip_metadata": True},
                    "priority": "interactive",
                    "client": {"name": "lucidra", "version": "0.6.0", "ref": "asset:test-1"},
                },
            )
            assert replay.status_code == 200 and replay.json()["id"] == job_id

            final = None
            deadline = time.monotonic() + 10.0
            while time.monotonic() < deadline:
                res = client.get(f"/api/v1/jobs/{job_id}")
                assert res.status_code == 200
                body = res.json()
                if body["state"] in ("succeeded", "failed", "cancelled"):
                    final = body
                    break
                time.sleep(0.02)

            assert final is not None and final["state"] == "succeeded"
            assert final["provenance"]["device"] == "fake"
            out_meta = final["outputs"][0]
            assert out_meta["width"] == 96 and out_meta["height"] == 64

            dl = client.get(out_meta["href"])
            assert dl.status_code == 200
            out_img = Image.open(io.BytesIO(dl.content))
            assert out_img.size == (96, 64)

            part = client.get(out_meta["href"], headers={"Range": "bytes=0-15"})
            assert part.status_code == 206 and part.content == dl.content[:16]

            # Embeddings & analyze without weights
            txt = client.post(
                "/api/v1/embeddings/text", json={"texts": ["mountain lake"], "encoding": "f16-b64"}
            )
            assert txt.status_code == 200
            assert len(base64.b64decode(txt.json()["items"][0]["vector"])) == 512 * 2

            info = client.get("/api/v1/embeddings/models/clip-vit-b32")
            assert info.status_code == 200 and len(info.json()["text_bias"]) == 512

            emb = client.post(
                "/api/v1/embeddings/image",
                files=[("files", ("thumb.png", png, "image/png"))],
            )
            assert emb.status_code == 200 and len(emb.json()["items"][0]["vector"]) == 512

            ana = client.post(
                "/api/v1/analyze",
                data={"want": "tags,faces"},
                files=[("files", ("thumb.png", png, "image/png"))],
            )
            assert ana.status_code == 200
            item0 = ana.json()["items"][0]
            assert len(item0["tags"]) >= 1
            assert len(item0["faces"]) == 1 and len(item0["faces"][0]["landmarks"]) == 5
    finally:
        asyncio.run(dispose_engine())
        get_settings.cache_clear()
