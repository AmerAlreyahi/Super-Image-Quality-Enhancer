"""Live /api/v1/ contract smoke tests against the running stack."""

import hashlib
import os
import time
import uuid
from collections.abc import Iterator
from typing import Any

import httpx
import pytest
import pyvips

pytestmark = pytest.mark.integration

BASE = os.environ.get("SIQE_TEST_BASE_URL", "http://localhost:8080")


@pytest.fixture(scope="module")
def client() -> Iterator[httpx.Client]:
    with httpx.Client(base_url=BASE, timeout=120) as c:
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


def _sample_png() -> tuple[bytes, str]:
    xy = pyvips.Image.xyz(64, 48)
    seed = uuid.uuid4().int % 50
    rgb = (
        (xy[0] / 64 * 255)
        .bandjoin([xy[1] / 48 * 255, ((xy[0] > 20) & (xy[1] > 12)).ifthenelse(220, 30 + seed)])
        .cast("uchar")
        .copy(interpretation="srgb")
    )
    data = bytes(rgb.pngsave_buffer())
    return data, hashlib.sha256(data).hexdigest()


def _wait_job(client: httpx.Client, job_id: str, seconds: float = 300) -> dict[str, Any]:
    deadline = time.monotonic() + seconds
    while True:
        job = client.get(f"/api/v1/jobs/{job_id}").raise_for_status().json()
        if job["state"] in ("succeeded", "failed", "cancelled"):
            return dict(job)
        if time.monotonic() > deadline:
            pytest.fail(f"v1 job stuck in {job['state']}: {job}")
        time.sleep(0.5)


def test_v1_health_and_capabilities_etag(client: httpx.Client) -> None:
    health = client.get("/api/v1/health").raise_for_status().json()
    assert health["status"] == "ok"

    caps = client.get("/api/v1/capabilities")
    assert caps.status_code == 200
    etag = caps.headers.get("etag")
    assert etag
    cached = client.get("/api/v1/capabilities", headers={"If-None-Match": etag})
    assert cached.status_code == 304


def test_v1_inputs_put_head_and_hash_mismatch(client: httpx.Client) -> None:
    data, sha = _sample_png()
    put_res = client.put(f"/api/v1/inputs/sha256:{sha}", content=data)
    assert put_res.status_code == 201, put_res.text
    assert put_res.json()["id"] == f"sha256:{sha}"
    assert (put_res.json()["width"], put_res.json()["height"]) == (64, 48)

    head_res = client.head(f"/api/v1/inputs/sha256:{sha}")
    assert head_res.status_code == 200

    bad = client.put(f"/api/v1/inputs/sha256:{'0' * 64}", content=data)
    assert bad.status_code == 422
    assert bad.json()["code"] == "input.hash_mismatch"


def test_v1_jobs_dry_run_and_idempotency(client: httpx.Client) -> None:
    install_res = client.post("/api/models/isnet-general/install").raise_for_status().json()
    if install_res["job"]:
        deadline = time.monotonic() + 300
        while (j := client.get(f"/api/jobs/{install_res['job']['id']}").json())["state"] not in (
            "succeeded",
            "failed",
            "cancelled",
        ):
            assert time.monotonic() < deadline, j
            time.sleep(1)
        assert j["state"] == "succeeded", j

    data, sha = _sample_png()
    client.put(f"/api/v1/inputs/sha256:{sha}", content=data).raise_for_status()

    dry = client.post(
        "/api/v1/jobs",
        json={
            "task": "background",
            "model": "isnet-general",
            "input": {"id": f"sha256:{sha}"},
            "dry_run": True,
        },
    )
    assert dry.status_code == 200, dry.text
    dry_body = dry.json()
    assert dry_body["state"] == "dry_run"
    plan = dry_body["plan"]
    assert (plan["output_width"], plan["output_height"]) == (64, 48)

    idem_key = str(uuid.uuid4())
    payload = {
        "task": "background",
        "model": "isnet-general",
        "input": {"id": f"sha256:{sha}"},
        "client": {"name": "integration", "ref": f"ref-{uuid.uuid4().hex[:6]}"},
    }
    first = client.post("/api/v1/jobs", json=payload, headers={"Idempotency-Key": idem_key})
    assert first.status_code == 202, first.text
    job_id = first.json()["id"]
    try:
        second = client.post("/api/v1/jobs", json=payload, headers={"Idempotency-Key": idem_key})
        assert second.status_code == 200, second.text
        assert second.json()["id"] == job_id

        finished = _wait_job(client, job_id)
        assert finished["state"] == "succeeded", finished
        assert finished["outputs"][0]["href"].startswith(f"/api/v1/jobs/{job_id}/outputs/")
    finally:
        client.delete(f"/api/v1/jobs/{job_id}")
