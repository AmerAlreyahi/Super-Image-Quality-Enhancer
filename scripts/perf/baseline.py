"""Phase S0 performance baseline script for SIQE Studio.

Measures every row of docs/plan/ai-focus.md §8 against a running stack and prints a
Markdown report suitable for pasting into docs/perf.md.
"""

from __future__ import annotations

import argparse
import contextlib
import dataclasses
import datetime as dt
import os
import platform
import re
import shutil
import subprocess
import sys
import time
import uuid
from pathlib import Path
from typing import Any, Literal

import httpx

ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT / "backend"

Mode = Literal["cpu", "gpu"]
FINISHED_STATES = frozenset({"succeeded", "failed", "cancelled"})


@dataclasses.dataclass(frozen=True)
class ServiceStat:
    name: str
    cpu_pct: float
    mem_mib: float
    mem_pct: float


@dataclasses.dataclass(frozen=True)
class ColdStartResult:
    ready_s: float
    workers_online_s: float | None


@dataclasses.dataclass(frozen=True)
class IdleResult:
    duration_s: float
    services: list[ServiceStat]
    db_commits_before: dict[str, int]
    db_commits_after: dict[str, int]
    db_writes_per_min: dict[str, float]


@dataclasses.dataclass(frozen=True)
class Upload8kResult:
    bytes_size: int
    accept_s: float
    ready_s: float


@dataclasses.dataclass(frozen=True)
class AiRunResult:
    label: str
    model_id: str
    input_mp: float
    output_mp: float
    device: str
    first_progress_s: float | None
    total_s: float
    state: str
    timed_out: bool
    last_progress: float
    output_mp_per_s: float | None
    note: str = ""


@dataclasses.dataclass(frozen=True)
class IntegrationRunResult:
    run_index: int
    exit_code: int
    elapsed_s: float
    summary: str


@dataclasses.dataclass(frozen=True)
class BaselineReport:
    timestamp_utc: str
    mode: Mode
    base_url: str
    host_os: str
    cpu_info: str
    gpu_info: str
    cold_start: ColdStartResult | None
    image_sizes_mib: dict[str, float]
    idle: IdleResult | None
    upload_8k: Upload8kResult | None
    ai_runs: list[AiRunResult]
    forge_contention: AiRunResult | None
    integration_runs: list[IntegrationRunResult]


def parse_size_mb(text: str) -> float:
    """Parse a Docker size token (e.g. '142.5MiB', '1.2GiB', '537MB', '9.3GB') into MiB."""
    head = text.strip().split("/")[0].strip()
    match = re.match(r"^([0-9]+(?:\.[0-9]+)?)\s*([A-Za-z]+)$", head)
    if not match:
        raise ValueError(f"Unrecognized size string: {text!r}")
    value = float(match.group(1))
    unit = match.group(2)
    factors_mib = {
        "B": 1.0 / (1024 * 1024),
        "kB": 1000.0 / (1024 * 1024),
        "KB": 1000.0 / (1024 * 1024),
        "KiB": 1.0 / 1024,
        "MB": 1_000_000.0 / (1024 * 1024),
        "MiB": 1.0,
        "GB": 1_000_000_000.0 / (1024 * 1024),
        "GiB": 1024.0,
        "TB": 1_000_000_000_000.0 / (1024 * 1024),
        "TiB": 1024.0 * 1024.0,
    }
    if unit not in factors_mib:
        raise ValueError(f"Unsupported size unit {unit!r} in {text!r}")
    return value * factors_mib[unit]


def parse_docker_stats(output: str) -> list[ServiceStat]:
    """Parse `docker stats --no-stream --format '{{.Name}}\\t{{.CPUPerc}}\\t{{.MemUsage}}\\t{{.MemPerc}}'`."""
    stats: list[ServiceStat] = []
    for raw_line in output.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        parts = line.split("\t")
        if len(parts) < 4:
            continue
        name, cpu_raw, mem_raw, mem_pct_raw = parts[:4]
        if "siqe-studio" not in name:
            continue
        cpu_pct = float(cpu_raw.strip().rstrip("%") or "0")
        mem_mib = parse_size_mb(mem_raw)
        mem_pct = float(mem_pct_raw.strip().rstrip("%") or "0")
        stats.append(ServiceStat(name=name, cpu_pct=cpu_pct, mem_mib=mem_mib, mem_pct=mem_pct))
    return sorted(stats, key=lambda s: s.name)


def parse_pg_xact(output: str) -> dict[str, int]:
    """Parse `psql -tAc` output of `datname|xact_commit` rows."""
    result: dict[str, int] = {}
    for raw_line in output.splitlines():
        line = raw_line.strip()
        if not line or "|" not in line:
            continue
        name, count_str = line.split("|", 1)
        result[name.strip()] = int(count_str.strip())
    return result


def compute_idle_db_writes_per_min(
    before: dict[str, int], after: dict[str, int], elapsed_s: float
) -> dict[str, float]:
    """Return commits/min per database plus a 'total' entry."""
    minutes = max(elapsed_s / 60.0, 1e-6)
    rates: dict[str, float] = {}
    total_delta = 0
    for db_name in sorted(set(before) | set(after)):
        delta = max(0, after.get(db_name, 0) - before.get(db_name, 0))
        total_delta += delta
        rates[db_name] = delta / minutes
    rates["total"] = total_delta / minutes
    return rates


def _run_cmd(
    args: list[str], *, cwd: Path = ROOT, timeout: int = 300, env: dict[str, str] | None = None
) -> subprocess.CompletedProcess[str]:
    return subprocess.run(  # noqa: S603
        args,
        cwd=str(cwd),
        env=env,
        text=True,
        capture_output=True,
        timeout=timeout,
        check=False,
    )


def _compose_files(mode: Mode) -> list[str]:
    if mode == "gpu":
        return ["-f", "compose.yaml", "-f", "compose.gpu.yaml"]
    return ["-f", "compose.yaml"]


def _wait_ready(client: httpx.Client, *, start_ts: float | None = None, timeout_s: float = 300.0) -> float:
    start = start_ts if start_ts is not None else time.monotonic()
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        try:
            r = client.get("/api/health/ready", timeout=5.0)
            if r.status_code == 200 and r.json().get("status") == "ok":
                return time.monotonic() - start
        except httpx.HTTPError:
            pass
        time.sleep(0.5)
    raise TimeoutError(f"Stack did not become ready within {timeout_s:.0f} s")


def _wait_workers(client: httpx.Client, start_ts: float, timeout_s: float = 120.0) -> float | None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        try:
            r = client.get("/api/system", timeout=5.0)
            if r.status_code == 200:
                workers = r.json().get("workers", [])
                online_kinds = {w["kind"] for w in workers if w.get("online")}
                if {"cpu", "gpu"} <= online_kinds:
                    return time.monotonic() - start_ts
        except httpx.HTTPError:
            pass
        time.sleep(0.5)
    return None


def measure_cold_start(client: httpx.Client, mode: Mode) -> ColdStartResult:
    files = _compose_files(mode)
    down = _run_cmd(["docker", "compose", *files, "down"], timeout=120)
    if down.returncode != 0:
        raise RuntimeError(f"docker compose down failed: {down.stderr}")
    t0 = time.monotonic()
    up = _run_cmd(["docker", "compose", *files, "up", "-d", "--no-build"], timeout=300)
    if up.returncode != 0:
        raise RuntimeError(f"docker compose up failed: {up.stderr}")
    ready_s = _wait_ready(client, start_ts=t0, timeout_s=300.0)
    workers_s = _wait_workers(client, t0, timeout_s=120.0)
    return ColdStartResult(ready_s=ready_s, workers_online_s=workers_s)


def collect_image_sizes() -> dict[str, float]:
    proc = _run_cmd(["docker", "images", "--format", "{{.Repository}}:{{.Tag}}\t{{.Size}}"], timeout=30)
    if proc.returncode != 0:
        return {}
    sizes: dict[str, float] = {}
    for line in proc.stdout.splitlines():
        if "\t" not in line:
            continue
        repo_tag, size_str = line.split("\t", 1)
        for suffix in ("siqe-studio-api:latest", "siqe-studio-ai:latest", "siqe-studio-web:latest"):
            if repo_tag.endswith(suffix):
                sizes[suffix] = parse_size_mb(size_str)
    return sizes


def _query_pg_xact() -> dict[str, int]:
    proc = _run_cmd(
        [
            "docker",
            "compose",
            "exec",
            "-T",
            "db",
            "psql",
            "-U",
            "siqe",
            "-d",
            "siqe",
            "-tAc",
            (
                "SELECT datname, xact_commit FROM pg_stat_database "
                "WHERE datname IN ('siqe', 'temporal', 'temporal_visibility') ORDER BY datname"
            ),
        ],
        timeout=30,
    )
    if proc.returncode != 0:
        return {}
    return parse_pg_xact(proc.stdout)


def _sample_docker_stats() -> list[ServiceStat]:
    proc = _run_cmd(
        [
            "docker",
            "stats",
            "--no-stream",
            "--format",
            "{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}",
        ],
        timeout=30,
    )
    if proc.returncode != 0:
        return []
    return parse_docker_stats(proc.stdout)


def measure_idle(idle_seconds: int) -> IdleResult:
    before = _query_pg_xact()
    t0 = time.monotonic()
    time.sleep(idle_seconds)
    elapsed = time.monotonic() - t0
    after = _query_pg_xact()
    stats = _sample_docker_stats()
    rates = compute_idle_db_writes_per_min(before, after, elapsed)
    return IdleResult(
        duration_s=elapsed,
        services=stats,
        db_commits_before=before,
        db_commits_after=after,
        db_writes_per_min=rates,
    )


def _make_synthetic_image(width: int, height: int, fmt: Literal["png", "jpeg"]) -> bytes:
    import pyvips

    xy = pyvips.Image.xyz(width, height)
    salt = uuid.uuid4().int % 30
    r = (xy[0] + salt) % 256
    g = (xy[1] * 2 + salt) % 256
    b = ((xy[0] + xy[1]) // 2 + salt) % 256
    rgb = r.bandjoin([g, b]).cast("uchar").copy(interpretation="srgb")
    if fmt == "jpeg":
        return bytes(rgb.jpegsave_buffer(Q=85))
    return bytes(rgb.pngsave_buffer())


def _upload_and_wait_ready(client: httpx.Client, filename: str, payload: bytes) -> tuple[str, float, float]:
    t0 = time.monotonic()
    resp = client.post(
        "/api/assets",
        params={"filename": filename},
        content=payload,
        headers={"Content-Type": "application/octet-stream"},
        timeout=120.0,
    )
    resp.raise_for_status()
    accept_s = time.monotonic() - t0
    body = resp.json()
    asset_id = str(body["asset"]["id"])
    deadline = t0 + 300.0
    while time.monotonic() < deadline:
        asset = client.get(f"/api/assets/{asset_id}", timeout=30.0).raise_for_status().json()
        if asset["status"] == "ready":
            return asset_id, accept_s, time.monotonic() - t0
        if asset["status"] == "failed":
            raise RuntimeError(f"Asset {asset_id} failed during ingest")
        time.sleep(0.25)
    raise TimeoutError(f"Asset {asset_id} did not become ready within 300 s")


def _delete_asset_tree(client: httpx.Client, asset_id: str) -> None:
    with contextlib.suppress(httpx.HTTPError):
        children = client.get("/api/assets", params={"parent_id": asset_id}, timeout=30.0)
        if children.status_code == 200:
            for child in children.json():
                client.delete(f"/api/assets/{child['id']}", timeout=30.0)
    with contextlib.suppress(httpx.HTTPError):
        client.delete(f"/api/assets/{asset_id}", timeout=30.0)


def measure_upload_8k(client: httpx.Client) -> Upload8kResult:
    payload = _make_synthetic_image(7680, 4320, "jpeg")
    asset_id, accept_s, ready_s = _upload_and_wait_ready(
        client, f"bench-8k-{uuid.uuid4().hex[:6]}.jpg", payload
    )
    try:
        return Upload8kResult(bytes_size=len(payload), accept_s=accept_s, ready_s=ready_s)
    finally:
        _delete_asset_tree(client, asset_id)


def _wait_job(
    client: httpx.Client, job_id: str, timeout_s: float
) -> tuple[dict[str, Any], float | None, float, bool]:
    t0 = time.monotonic()
    first_progress_s: float | None = None
    last_job: dict[str, Any] = {}
    while True:
        elapsed = time.monotonic() - t0
        last_job = client.get(f"/api/jobs/{job_id}", timeout=30.0).raise_for_status().json()
        state = str(last_job["state"])
        progress = float(last_job.get("progress") or 0.0)
        # AiRunWorkflow marks state='running' with progress=0.0 before queuing on siqe-gpu.
        if first_progress_s is None and progress > 0.0:
            first_progress_s = elapsed
        if state in FINISHED_STATES:
            return last_job, first_progress_s, elapsed, False
        if elapsed >= timeout_s:
            with contextlib.suppress(httpx.HTTPError):
                client.post(f"/api/jobs/{job_id}/cancel", timeout=15.0)
            cancel_deadline = time.monotonic() + 30.0
            while time.monotonic() < cancel_deadline:
                last_job = client.get(f"/api/jobs/{job_id}", timeout=30.0).raise_for_status().json()
                if last_job["state"] in FINISHED_STATES:
                    break
                time.sleep(0.5)
            return last_job, first_progress_s, time.monotonic() - t0, True
        time.sleep(0.25)


def _ensure_model_installed(client: httpx.Client, model_id: str) -> None:
    models = client.get("/api/models", timeout=30.0).raise_for_status().json()
    current = next((m for m in models if m["id"] == model_id), None)
    if current is not None and current["status"] == "installed":
        return
    resp = client.post(f"/api/models/{model_id}/install", timeout=30.0).raise_for_status().json()
    if resp.get("job"):
        job, _, _, timed_out = _wait_job(client, str(resp["job"]["id"]), timeout_s=600.0)
        if timed_out or job["state"] != "succeeded":
            raise RuntimeError(f"Failed to install model {model_id}: {job}")


def _run_ai_benchmark(
    client: httpx.Client,
    *,
    label: str,
    asset_id: str,
    model_id: str,
    input_mp: float,
    timeout_s: float,
    mask: dict[str, Any] | None = None,
    note: str = "",
) -> AiRunResult:
    _ensure_model_installed(client, model_id)
    payload: dict[str, Any] = {"asset_id": asset_id, "model_id": model_id}
    if mask is not None:
        payload["mask"] = mask
    started = client.post("/api/ai/runs", json=payload, timeout=60.0).raise_for_status().json()
    plan = started["plan"]
    output_mp = float(plan["output_megapixels"])
    device = str(plan["device"])
    job_id = str(started["job"]["id"])

    job, first_progress_s, total_s, timed_out = _wait_job(client, job_id, timeout_s=timeout_s)
    state = str(job["state"])
    last_progress = float(job.get("progress") or 0.0)
    result_asset_id = (job.get("result") or {}).get("asset_id")
    if result_asset_id:
        _delete_asset_tree(client, str(result_asset_id))
    mp_per_s = (output_mp / total_s) if (not timed_out and state == "succeeded" and total_s > 0) else None
    return AiRunResult(
        label=label,
        model_id=model_id,
        input_mp=input_mp,
        output_mp=output_mp,
        device=device,
        first_progress_s=first_progress_s,
        total_s=total_s,
        state=state,
        timed_out=timed_out,
        last_progress=last_progress,
        output_mp_per_s=mp_per_s,
        note=note,
    )


def measure_ai_suite(client: httpx.Client, max_ai_seconds: int) -> list[AiRunResult]:
    results: list[AiRunResult] = []
    img_1mp = _make_synthetic_image(1000, 1000, "png")
    img_24mp = _make_synthetic_image(6000, 4000, "jpeg")
    asset_1mp, _, _ = _upload_and_wait_ready(client, f"bench-1mp-{uuid.uuid4().hex[:6]}.png", img_1mp)
    asset_24mp, _, _ = _upload_and_wait_ready(client, f"bench-24mp-{uuid.uuid4().hex[:6]}.jpg", img_24mp)
    try:
        results.append(
            _run_ai_benchmark(
                client,
                label="Real-ESRGAN x4plus (1 MP)",
                asset_id=asset_1mp,
                model_id="realesrgan-x4plus",
                input_mp=1.0,
                timeout_s=float(max_ai_seconds),
            )
        )
        results.append(
            _run_ai_benchmark(
                client,
                label="Real-ESRGAN x4plus (24 MP)",
                asset_id=asset_24mp,
                model_id="realesrgan-x4plus",
                input_mp=24.0,
                timeout_s=float(max_ai_seconds),
            )
        )
        results.append(
            _run_ai_benchmark(
                client,
                label="LaMa erase (1 MP)",
                asset_id=asset_1mp,
                model_id="lama-erase",
                input_mp=1.0,
                timeout_s=float(max_ai_seconds),
                mask={"strokes": [{"points": [[0.4, 0.5], [0.6, 0.5]], "radius": 0.1}]},
            )
        )
        results.append(
            _run_ai_benchmark(
                client,
                label="NAFNet deblur (1 MP)",
                asset_id=asset_1mp,
                model_id="nafnet-deblur",
                input_mp=1.0,
                timeout_s=float(max_ai_seconds),
            )
        )
        results.append(
            _run_ai_benchmark(
                client,
                label="ISNet background (1 MP)",
                asset_id=asset_1mp,
                model_id="isnet-general",
                input_mp=1.0,
                timeout_s=float(max_ai_seconds),
            )
        )
    finally:
        _delete_asset_tree(client, asset_1mp)
        _delete_asset_tree(client, asset_24mp)
    return results


def measure_forge_contention(client: httpx.Client, max_ai_seconds: int) -> AiRunResult:
    _ensure_model_installed(client, "realesrgan-x4plus")
    asset_ids: list[str] = []
    dataset_id: str | None = None
    project_id: str | None = None
    run_id: str | None = None
    ai_asset_id: str | None = None
    try:
        for idx in range(4):
            aid, _, _ = _upload_and_wait_ready(
                client,
                f"forge-ds-{idx}-{uuid.uuid4().hex[:6]}.png",
                _make_synthetic_image(320, 240, "png"),
            )
            asset_ids.append(aid)

        ds_resp = (
            client.post(
                "/api/forge/datasets",
                json={
                    "name": f"Bench DS {uuid.uuid4().hex[:6]}",
                    "source": {"kind": "assets", "asset_ids": asset_ids},
                    "settings": {
                        "crop": 96,
                        "crops_per_image": 3,
                        "min_width": 200,
                        "min_height": 200,
                        "val_every": 2,
                    },
                },
                timeout=30.0,
            )
            .raise_for_status()
            .json()
        )
        dataset_id = str(ds_resp["id"])
        ds_job, _, _, ds_to = _wait_job(client, str(ds_resp["job_id"]), timeout_s=300.0)
        if ds_to or ds_job["state"] != "succeeded":
            raise RuntimeError(f"Forge dataset build failed: {ds_job}")

        proj_resp = (
            client.post(
                "/api/forge/projects",
                json={"name": f"Bench ESPCN {uuid.uuid4().hex[:6]}", "template": "espcn"},
                timeout=30.0,
            )
            .raise_for_status()
            .json()
        )
        project_id = str(proj_resp["id"])

        run_resp = (
            client.post(
                f"/api/forge/projects/{project_id}/runs",
                json={
                    "dataset_id": dataset_id,
                    "settings": {"steps": 1_000_000, "batch": 2, "patch": 16, "val_every": 10_000},
                },
                timeout=30.0,
            )
            .raise_for_status()
            .json()
        )
        run_id = str(run_resp["id"])

        # Wait until Forge training is actively executing on the siqe-gpu queue.
        deadline = time.monotonic() + 180.0
        while time.monotonic() < deadline:
            run_data = client.get(f"/api/forge/runs/{run_id}", timeout=30.0).raise_for_status().json()["run"]
            if run_data["state"] == "running" and int(run_data.get("step") or 0) > 0:
                break
            time.sleep(0.5)
        else:
            raise TimeoutError("Forge training run never started executing")

        ai_asset_id, _, _ = _upload_and_wait_ready(
            client,
            f"bench-tiny-{uuid.uuid4().hex[:6]}.png",
            _make_synthetic_image(160, 120, "png"),
        )
        # Wait at least 240 s so a full ~180 s Forge training chunk can finish and show queue wait.
        return _run_ai_benchmark(
            client,
            label="AI Lab during Forge training (160×120)",
            asset_id=ai_asset_id,
            model_id="realesrgan-x4plus",
            input_mp=(160 * 120) / 1_000_000,
            timeout_s=float(max(max_ai_seconds, 240)),
            note="Queued while Forge training chunk held siqe-gpu",
        )
    finally:
        if run_id is not None:
            try:
                client.post(f"/api/forge/runs/{run_id}/stop", timeout=30.0)
                stop_deadline = time.monotonic() + 120.0
                while time.monotonic() < stop_deadline:
                    r = client.get(f"/api/forge/runs/{run_id}", timeout=30.0).json()["run"]
                    if r["state"] in FINISHED_STATES:
                        break
                    time.sleep(1.0)
                client.delete(f"/api/forge/runs/{run_id}", timeout=30.0)
            except httpx.HTTPError:
                pass
        if project_id is not None:
            with contextlib.suppress(httpx.HTTPError):
                client.delete(f"/api/forge/projects/{project_id}", timeout=30.0)
        if dataset_id is not None:
            with contextlib.suppress(httpx.HTTPError):
                client.delete(f"/api/forge/datasets/{dataset_id}", timeout=30.0)
        if ai_asset_id is not None:
            _delete_asset_tree(client, ai_asset_id)
        for aid in asset_ids:
            _delete_asset_tree(client, aid)


def measure_integration_runs(base_url: str, runs: int) -> list[IntegrationRunResult]:
    uv_bin = shutil.which("uv") or str(Path.home() / ".local" / "bin" / "uv")
    results: list[IntegrationRunResult] = []
    env = {**os.environ, "SIQE_TEST_BASE_URL": base_url}
    for idx in range(1, runs + 1):
        t0 = time.monotonic()
        proc = _run_cmd(
            [uv_bin, "run", "--project", str(BACKEND_DIR), "pytest", "-m", "integration", "-q"],
            cwd=BACKEND_DIR,
            env=env,
            timeout=1800,
        )
        elapsed = time.monotonic() - t0
        lines = [ln.strip() for ln in (proc.stdout + "\n" + proc.stderr).splitlines() if ln.strip()]
        summary = lines[-1] if lines else f"exit={proc.returncode}"
        results.append(
            IntegrationRunResult(
                run_index=idx,
                exit_code=proc.returncode,
                elapsed_s=elapsed,
                summary=summary,
            )
        )
    return results


def _fmt_s(value: float | None) -> str:
    if value is None:
        return "—"
    return f"{value:.2f} s"


def format_markdown(report: BaselineReport) -> str:
    lines: list[str] = [
        "# SIQE Studio Performance Baseline (S0)",
        "",
        f"- **Measured (UTC):** {report.timestamp_utc}",
        f"- **Mode:** `{report.mode}` (`{report.base_url}`)",
        f"- **Host:** {report.host_os}",
        f"- **CPU:** {report.cpu_info}",
        f"- **GPU:** {report.gpu_info}",
        "",
        "## 1. Cold start & Docker images",
        "",
    ]
    if report.cold_start is not None:
        ready_row = (
            f"| `docker compose down && up -d` → `/api/health/ready` "
            f"| {report.cold_start.ready_s:.2f} s | ≤ 10 s Docker |"
        )
        workers_row = (
            f"| `docker compose up -d` → both workers online "
            f"| {_fmt_s(report.cold_start.workers_online_s)} | — |"
        )
        lines.extend(
            [
                "| Metric | Measured | Target (post-S3) |",
                "|---|---|---|",
                ready_row,
                workers_row,
                "",
            ]
        )
    else:
        lines.append("_Cold start skipped._\n")

    if report.image_sizes_mib:
        lines.extend(["| Image | Size |", "|---|---|"])
        for name, mib in sorted(report.image_sizes_mib.items()):
            val = f"{mib / 1024:.2f} GiB" if mib >= 1024 else f"{mib:.1f} MiB"
            lines.append(f"| `{name}` | {val} |")
        lines.append("")

    lines.extend(["## 2. Idle resource usage & database writes", ""])
    if report.idle is not None:
        lines.append(
            f"Measured after {report.idle.duration_s:.0f} s idle with no active jobs and no browser open."
        )
        lines.append("")
        if report.idle.services:
            total_rss = sum(s.mem_mib for s in report.idle.services)
            total_cpu = sum(s.cpu_pct for s in report.idle.services)
            lines.extend(["| Container | CPU % | Memory (MiB) | Mem % |", "|---|---|---|---|"])
            for s in report.idle.services:
                lines.append(f"| `{s.name}` | {s.cpu_pct:.2f}% | {s.mem_mib:.1f} MiB | {s.mem_pct:.2f}% |")
            lines.append(f"| **Total (stack)** | **{total_cpu:.2f}%** | **{total_rss:.1f} MiB** | — |")
            lines.append("")
        if report.idle.db_writes_per_min:
            lines.extend(
                [
                    "| Database | Commits before | Commits after | Idle commits/min |",
                    "|---|---|---|---|",
                ]
            )
            for db_name in sorted(k for k in report.idle.db_writes_per_min if k != "total"):
                b = report.idle.db_commits_before.get(db_name, 0)
                a = report.idle.db_commits_after.get(db_name, 0)
                r = report.idle.db_writes_per_min[db_name]
                lines.append(f"| `{db_name}` | {b} | {a} | {r:.1f}/min |")
            lines.append(f"| **Total** | — | — | **{report.idle.db_writes_per_min['total']:.1f}/min** |")
            lines.append("")
    else:
        lines.append("_Idle measurement skipped._\n")

    lines.extend(["## 3. 8K upload & ingest", ""])
    if report.upload_8k is not None:
        mb = report.upload_8k.bytes_size / (1024 * 1024)
        lines.extend(
            [
                "| Metric | Measured | Target (post-S3) |",
                "|---|---|---|",
                f"| 8K (7680×4320) JPEG payload | {mb:.2f} MiB | — |",
                f"| `POST /api/assets` accept | {report.upload_8k.accept_s:.2f} s | ≤ 0.20 s (24 MP) |",
                f"| Upload → asset `ready` (preview + pyramid) | {report.upload_8k.ready_s:.2f} s | — |",
                "",
            ]
        )
    else:
        lines.append("_8K upload measurement skipped._\n")

    lines.extend(["## 4. AI Lab & Forge contention", ""])
    all_runs = [*report.ai_runs]
    if report.forge_contention is not None:
        all_runs.append(report.forge_contention)
    if all_runs:
        header = (
            "| Workload | Device | Input → Output | Click → first progress "
            "| Total time | Output MP/s | Status |"
        )
        lines.extend([header, "|---|---|---|---|---|---|---|"])
        for run in all_runs:
            mp_s = f"{run.output_mp_per_s:.3f} MP/s" if run.output_mp_per_s is not None else "—"
            status = (
                f"timed out / cancelled at {run.last_progress * 100:.0f}%" if run.timed_out else run.state
            )
            total_str = f">{run.total_s:.1f} s" if run.timed_out else f"{run.total_s:.2f} s"
            lines.append(
                f"| {run.label} (`{run.model_id}`) | `{run.device}` | "
                f"{run.input_mp:.2f} → {run.output_mp:.2f} MP | "
                f"{_fmt_s(run.first_progress_s)} | {total_str} | {mp_s} | {status} |"
            )
        lines.append("")
    else:
        lines.append("_AI Lab benchmarks skipped._\n")

    lines.extend(["## 5. Integration suite reliability", ""])
    if report.integration_runs:
        passed_runs = sum(1 for r in report.integration_runs if r.exit_code == 0)
        lines.append(
            f"Passed **{passed_runs}/{len(report.integration_runs)}** runs "
            f"(failure rate {(1 - passed_runs / len(report.integration_runs)) * 100:.0f}%)."
        )
        lines.append("")
        lines.extend(["| Run | Exit | Elapsed | Summary |", "|---|---|---|---|"])
        for r in report.integration_runs:
            lines.append(f"| {r.run_index} | {r.exit_code} | {r.elapsed_s:.1f} s | {r.summary} |")
        lines.append("")
    else:
        lines.append("_Integration runs skipped._\n")

    return "\n".join(lines)


def _detect_host() -> tuple[str, str, str]:
    host_os = f"{platform.system()} {platform.release()} ({platform.machine()})"
    cpu = platform.processor() or "unknown"
    try:
        for line in Path("/proc/cpuinfo").read_text().splitlines():
            if line.startswith("model name"):
                cpu = line.split(":", 1)[1].strip()
                break
    except OSError:
        pass
    cpu_info = f"{cpu} ({os.cpu_count() or '?'} logical cores)"
    gpu_info = "none / unverified (no CUDA adapter visible)"
    nvsmi = shutil.which("nvidia-smi")
    if nvsmi:
        proc = _run_cmd([nvsmi, "-L"], timeout=10)
        if proc.returncode == 0 and proc.stdout.strip():
            gpu_info = proc.stdout.strip().splitlines()[0]
    return host_os, cpu_info, gpu_info


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Measure S0 baseline for SIQE Studio.")
    parser.add_argument("--base-url", default="http://localhost:8080")
    parser.add_argument("--mode", choices=["cpu", "gpu"], default="cpu")
    parser.add_argument("--idle-seconds", type=int, default=300)
    parser.add_argument("--max-ai-seconds", type=int, default=300)
    parser.add_argument("--integration-runs", type=int, default=5)
    parser.add_argument("--skip-cold-start", action="store_true")
    parser.add_argument("--skip-idle", action="store_true")
    parser.add_argument("--skip-upload-8k", action="store_true")
    parser.add_argument("--skip-ai", action="store_true")
    parser.add_argument("--skip-forge-contention", action="store_true")
    parser.add_argument("--skip-integration", action="store_true")
    parser.add_argument("--output", type=Path, default=None)
    args = parser.parse_args(argv)

    mode: Mode = args.mode
    host_os, cpu_info, gpu_info = _detect_host()
    print(f"[baseline] mode={mode} base_url={args.base_url}", file=sys.stderr, flush=True)

    with httpx.Client(base_url=args.base_url, timeout=60.0) as client:
        cold_start: ColdStartResult | None = None
        if not args.skip_cold_start:
            print("[baseline] measuring cold start...", file=sys.stderr, flush=True)
            cold_start = measure_cold_start(client, mode)
        else:
            _wait_ready(client, timeout_s=60.0)

        image_sizes = collect_image_sizes()

        idle: IdleResult | None = None
        if not args.skip_idle:
            print(f"[baseline] measuring idle for {args.idle_seconds}s...", file=sys.stderr, flush=True)
            idle = measure_idle(args.idle_seconds)

        upload_8k: Upload8kResult | None = None
        if not args.skip_upload_8k:
            print("[baseline] measuring 8K upload...", file=sys.stderr, flush=True)
            upload_8k = measure_upload_8k(client)

        ai_runs: list[AiRunResult] = []
        if not args.skip_ai:
            print("[baseline] running AI Lab benchmarks...", file=sys.stderr, flush=True)
            ai_runs = measure_ai_suite(client, args.max_ai_seconds)

        forge_contention: AiRunResult | None = None
        if not args.skip_forge_contention:
            print("[baseline] measuring Forge training contention...", file=sys.stderr, flush=True)
            forge_contention = measure_forge_contention(client, args.max_ai_seconds)

    integration_runs: list[IntegrationRunResult] = []
    if not args.skip_integration and args.integration_runs > 0:
        print(
            f"[baseline] running integration suite x{args.integration_runs}...", file=sys.stderr, flush=True
        )
        integration_runs = measure_integration_runs(args.base_url, args.integration_runs)

    report = BaselineReport(
        timestamp_utc=dt.datetime.now(dt.UTC).strftime("%Y-%m-%d %H:%M:%S UTC"),
        mode=mode,
        base_url=args.base_url,
        host_os=host_os,
        cpu_info=cpu_info,
        gpu_info=gpu_info,
        cold_start=cold_start,
        image_sizes_mib=image_sizes,
        idle=idle,
        upload_8k=upload_8k,
        ai_runs=ai_runs,
        forge_contention=forge_contention,
        integration_runs=integration_runs,
    )
    rendered = format_markdown(report)
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered + "\n", encoding="utf-8")
    print(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
