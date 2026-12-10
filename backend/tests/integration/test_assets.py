"""Upload → prepare → edit → export → download, against a running stack.

Each run uploads a freshly generated image so the duplicate check never short-circuits it.
"""

import os
import time
import uuid
from typing import Any

import httpx
import pytest
import pyvips

pytestmark = pytest.mark.integration

BASE = os.environ.get("SIQE_TEST_BASE_URL", "http://localhost:8080")


@pytest.fixture(scope="module")
def client() -> httpx.Client:
    with httpx.Client(base_url=BASE, timeout=60) as c:
        deadline = time.monotonic() + 120
        while True:
            try:
                if c.get("/api/health/ready").json().get("status") == "ok":
                    break
            except httpx.HTTPError:
                pass
            if time.monotonic() > deadline:
                pytest.fail("stack did not become ready within 120 s")
            time.sleep(2)
        yield c


def _unique_jpeg(width: int = 640, height: int = 400) -> bytes:
    """A gradient with a random stripe, so its hash is new on every run."""
    stripe = uuid.uuid4().int % (height - 10)
    image = pyvips.Image.xyz(width, height)
    rgb = (image[0] / width * 255).bandjoin([image[1] / height * 255, (image[1] > stripe) * 180])
    return bytes(rgb.cast("uchar").copy(interpretation="srgb").jpegsave_buffer(Q=90))


def _upload(client: httpx.Client, data: bytes, name: str) -> httpx.Response:
    return client.post(
        "/api/assets",
        params={"filename": name},
        content=data,
        headers={"Content-Type": "application/octet-stream"},
    )


def _wait_job(client: httpx.Client, job_id: str, seconds: float = 180) -> dict[str, Any]:
    deadline = time.monotonic() + seconds
    while True:
        job = client.get(f"/api/jobs/{job_id}").json()
        if job["state"] in ("succeeded", "failed", "cancelled"):
            return dict(job)
        if time.monotonic() > deadline:
            pytest.fail(f"job stuck in {job['state']}: {job['message']}")
        time.sleep(0.5)


@pytest.fixture(scope="module")
def asset(client: httpx.Client) -> dict[str, Any]:
    response = _upload(client, _unique_jpeg(), "gradient test.jpg")
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["duplicate"] is False
    assert body["asset"]["status"] == "processing"
    job = _wait_job(client, body["job"]["id"])
    assert job["state"] == "succeeded", job
    ready = client.get(f"/api/assets/{body['asset']['id']}").json()
    yield ready
    client.delete(f"/api/assets/{ready['id']}")


def test_catalog_lists_ops_and_formats(client: httpx.Client) -> None:
    catalog = client.get("/api/ops").raise_for_status().json()
    assert [op["id"] for op in catalog["ops"]][:3] == ["temperature", "tint", "exposure"]
    assert {f["id"] for f in catalog["formats"]} >= {"jpeg", "png", "webp", "avif", "tiff"}
    assert catalog["max_upload_mb"] > 0


def test_uploaded_image_becomes_ready_with_previews(client: httpx.Client, asset: dict[str, Any]) -> None:
    assert asset["status"] == "ready"
    assert (asset["width"], asset["height"]) == (640, 400)
    assert asset["original_name"] == "gradient test.jpg"
    for key in ("thumb_url", "preview_url"):
        response = client.get(asset[key])
        assert response.status_code == 200
        assert response.headers["content-type"] == "image/webp"
    dzi = client.get(asset["dzi_url"])
    assert dzi.status_code == 200
    assert b'TileSize="510"' in dzi.content


def test_same_file_twice_is_a_duplicate(client: httpx.Client, asset: dict[str, Any]) -> None:
    original = client.get(asset["original_url"]).raise_for_status().content
    again = _upload(client, original, "copy.jpg")
    assert again.status_code == 200
    assert again.json()["duplicate"] is True
    assert again.json()["asset"]["id"] == asset["id"]


def test_unreadable_upload_is_rejected(client: httpx.Client) -> None:
    response = _upload(client, b"this is not an image " + uuid.uuid4().bytes, "notes.jpg")
    assert response.status_code == 422
    assert response.headers["content-type"].startswith("application/problem+json")
    assert response.json()["code"] == "image.unreadable"


def test_deep_zoom_paths_cannot_escape(client: httpx.Client, asset: dict[str, Any]) -> None:
    response = client.get(f"/api/assets/{asset['id']}/dz/..%2F..%2F..%2Fetc%2Fpasswd")
    assert response.status_code == 404


def test_delete_asset_removes_record_and_files(client: httpx.Client) -> None:
    response = _upload(client, _unique_jpeg(320, 200), "delete me.jpg")
    assert response.status_code == 201, response.text
    body = response.json()
    asset_id = body["asset"]["id"]
    job = _wait_job(client, body["job"]["id"])
    assert job["state"] == "succeeded", job

    deleted = client.delete(f"/api/assets/{asset_id}")
    assert deleted.status_code == 204
    gone = client.get(f"/api/assets/{asset_id}")
    assert gone.status_code == 404
    assert gone.json()["code"] == "asset.not_found"
