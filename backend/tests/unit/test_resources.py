import asyncio
from pathlib import Path

import pytest

from siqe.core.config import Settings
from siqe.system.resources import cgroup_cpu_limit, cgroup_memory_limit, cgroup_memory_usage, disk_info
from siqe.workers.heartbeat import HeartbeatLoop


def test_cgroup_v2_limits(tmp_path: Path) -> None:
    (tmp_path / "memory.max").write_text("2147483648\n")
    (tmp_path / "memory.current").write_text("1073741824\n")
    (tmp_path / "cpu.max").write_text("200000 100000\n")
    assert cgroup_memory_limit(tmp_path) == 2 * 1024**3
    assert cgroup_memory_usage(tmp_path) == 1024**3
    assert cgroup_cpu_limit(tmp_path) == 2.0


def test_cgroup_unlimited(tmp_path: Path) -> None:
    (tmp_path / "memory.max").write_text("max\n")
    (tmp_path / "cpu.max").write_text("max 100000\n")
    assert cgroup_memory_limit(tmp_path) is None
    assert cgroup_cpu_limit(tmp_path) is None


def test_cgroup_v1_unlimited_sentinel(tmp_path: Path) -> None:
    (tmp_path / "memory").mkdir()
    (tmp_path / "memory" / "memory.limit_in_bytes").write_text("9223372036854771712\n")
    assert cgroup_memory_limit(tmp_path) is None


def test_no_cgroup_files(tmp_path: Path) -> None:
    assert cgroup_memory_limit(tmp_path) is None
    assert cgroup_cpu_limit(tmp_path) is None


def test_disk_info_walks_up_to_an_existing_directory(tmp_path: Path) -> None:
    info = disk_info(tmp_path / "does" / "not" / "exist")
    assert info.total_bytes > 0
    assert 0 < info.free_ratio <= 1


def test_default_worker_heartbeat_is_60s(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SIQE_WORKER_HEARTBEAT_SECONDS", raising=False)
    assert Settings(_env_file=None).worker_heartbeat_seconds == 60.0


async def test_heartbeat_loop_beats_immediately_and_sleeps_setting(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = Settings(_env_file=None, worker_heartbeat_seconds=60.0)
    loop = HeartbeatLoop("cpu", settings)
    beats = 0
    sleeps: list[float] = []

    async def fake_beat() -> None:
        nonlocal beats
        beats += 1

    async def fake_sleep(seconds: float) -> None:
        sleeps.append(seconds)
        raise asyncio.CancelledError

    monkeypatch.setattr(loop, "beat", fake_beat)
    monkeypatch.setattr("siqe.workers.heartbeat.asyncio.sleep", fake_sleep)

    with pytest.raises(asyncio.CancelledError):
        await loop._run()

    assert beats == 1
    assert sleeps == [60.0]
