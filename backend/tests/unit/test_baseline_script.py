"""Unit tests for pure helpers in scripts/perf/baseline.py."""

import importlib.util
from pathlib import Path
from types import ModuleType

import pytest

BASELINE_PATH = Path(__file__).resolve().parents[3] / "scripts" / "perf" / "baseline.py"


def _load_baseline() -> ModuleType:
    spec = importlib.util.spec_from_file_location("siqe_perf_baseline", BASELINE_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    import sys

    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


baseline = _load_baseline()


@pytest.mark.parametrize(
    ("raw", "expected_mib"),
    [
        ("512KiB", 0.5),
        ("142.5MiB / 1.5GiB", 142.5),
        ("2GiB", 2048.0),
        ("537MB", 537 * 1_000_000 / (1024 * 1024)),
        ("9.3GB", 9.3 * 1_000_000_000 / (1024 * 1024)),
    ],
)
def test_parse_size_mb(raw: str, expected_mib: float) -> None:
    assert baseline.parse_size_mb(raw) == pytest.approx(expected_mib, rel=1e-4)


def test_parse_docker_stats_filters_and_sorts() -> None:
    sample = "\n".join(
        [
            "metabase\t0.10%\t500MiB / 4GiB\t12.50%",
            "siqe-studio-worker-1\t1.25%\t210MiB / 4GiB\t5.25%",
            "siqe-studio-api-1\t0.05%\t140MiB / 1.5GiB\t9.10%",
        ]
    )
    stats = baseline.parse_docker_stats(sample)
    assert [s.name for s in stats] == ["siqe-studio-api-1", "siqe-studio-worker-1"]
    assert stats[0].cpu_pct == pytest.approx(0.05)
    assert stats[0].mem_mib == pytest.approx(140.0)
    assert stats[1].mem_pct == pytest.approx(5.25)


def test_parse_pg_xact_and_idle_rate() -> None:
    before = baseline.parse_pg_xact("siqe|100\ntemporal|200\ntemporal_visibility|50\n")
    after = baseline.parse_pg_xact("siqe|112\ntemporal|218\ntemporal_visibility|50\n")
    rates = baseline.compute_idle_db_writes_per_min(before, after, elapsed_s=120.0)
    assert rates["siqe"] == pytest.approx(6.0)
    assert rates["temporal"] == pytest.approx(9.0)
    assert rates["temporal_visibility"] == pytest.approx(0.0)
    assert rates["total"] == pytest.approx(15.0)


def test_format_markdown_includes_all_sections() -> None:
    report = baseline.BaselineReport(
        timestamp_utc="2026-12-06 12:00:00 UTC",
        mode="cpu",
        base_url="http://localhost:8080",
        host_os="Linux 6.18 (x86_64)",
        cpu_info="Test CPU (16 logical cores)",
        gpu_info="none / unverified",
        cold_start=baseline.ColdStartResult(ready_s=18.4, workers_online_s=21.2),
        image_sizes_mib={"siqe-studio-api:latest": 540.0, "siqe-studio-ai:latest": 9500.0},
        idle=baseline.IdleResult(
            duration_s=300.0,
            services=[baseline.ServiceStat("siqe-studio-api-1", 0.2, 150.0, 10.0)],
            db_commits_before={"siqe": 100},
            db_commits_after={"siqe": 160},
            db_writes_per_min={"siqe": 12.0, "total": 12.0},
        ),
        upload_8k=baseline.Upload8kResult(bytes_size=8_388_608, accept_s=0.45, ready_s=4.2),
        ai_runs=[
            baseline.AiRunResult(
                label="Real-ESRGAN x4plus (24 MP)",
                model_id="realesrgan-x4plus",
                input_mp=24.0,
                output_mp=384.0,
                device="cpu",
                first_progress_s=1.2,
                total_s=180.4,
                state="cancelled",
                timed_out=True,
                last_progress=0.05,
                output_mp_per_s=None,
            )
        ],
        forge_contention=None,
        integration_runs=[
            baseline.IntegrationRunResult(run_index=1, exit_code=0, elapsed_s=42.0, summary="10 passed")
        ],
    )
    md = baseline.format_markdown(report)
    assert "## 1. Cold start & Docker images" in md
    assert "## 2. Idle resource usage & database writes" in md
    assert "## 3. 8K upload & ingest" in md
    assert "## 4. AI Lab & Forge contention" in md
    assert "## 5. Integration suite reliability" in md
    assert "timed out / cancelled at 5%" in md
    assert "18.40 s" in md
