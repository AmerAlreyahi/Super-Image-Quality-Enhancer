"""Container-aware CPU, memory and disk readings.

Inside Docker, ``psutil`` reports the host's totals. The limits that actually apply to us
come from cgroups, so every reading here takes the smaller of the two.
"""

import os
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from threading import Lock
from typing import Any

import psutil

CGROUP_ROOT = Path("/sys/fs/cgroup")
_UNLIMITED = 1 << 60  # cgroup v1 reports "unlimited" as a huge number


def _read(path: Path) -> str | None:
    try:
        return path.read_text().strip()
    except OSError:
        return None


def cgroup_memory_limit(root: Path = CGROUP_ROOT) -> int | None:
    for raw in (_read(root / "memory.max"), _read(root / "memory" / "memory.limit_in_bytes")):
        if raw is None:
            continue
        if raw == "max":
            return None
        try:
            value = int(raw)
        except ValueError:
            continue
        return None if value >= _UNLIMITED else value
    return None


def cgroup_memory_usage(root: Path = CGROUP_ROOT) -> int | None:
    for raw in (_read(root / "memory.current"), _read(root / "memory" / "memory.usage_in_bytes")):
        if raw is not None:
            try:
                return int(raw)
            except ValueError:
                continue
    return None


def cgroup_cpu_limit(root: Path = CGROUP_ROOT) -> float | None:
    raw = _read(root / "cpu.max")
    if raw:
        quota, _, period = raw.partition(" ")
        if quota != "max" and period:
            return int(quota) / int(period)
    return None


@dataclass(frozen=True)
class MemoryInfo:
    total_bytes: int
    available_bytes: int
    limited_by_container: bool


@dataclass(frozen=True)
class DiskInfo:
    path: str
    total_bytes: int
    free_bytes: int

    @property
    def free_ratio(self) -> float:
        return self.free_bytes / self.total_bytes if self.total_bytes else 0.0


@dataclass(frozen=True)
class CpuInfo:
    logical_cores: int
    usable_cores: float
    load_percent: float


def memory_info(root: Path = CGROUP_ROOT) -> MemoryInfo:
    vm = psutil.virtual_memory()
    limit = cgroup_memory_limit(root)
    if limit is None or limit >= vm.total:
        return MemoryInfo(vm.total, vm.available, limited_by_container=False)
    used = cgroup_memory_usage(root) or 0
    return MemoryInfo(limit, max(0, min(vm.available, limit - used)), limited_by_container=True)


# The free-disk reserve is a share of the disk, capped so a big drive isn't held back for nothing
# (5% of 2 TB would keep 100 GB free).
MAX_DISK_RESERVE_BYTES = 20 * 10**9


def disk_reserve(total_bytes: int, ratio: float) -> int:
    """Bytes kept free on the data volume: ``ratio`` of the disk, at most 20 GB."""
    return int(min(total_bytes * ratio, MAX_DISK_RESERVE_BYTES))


def disk_info(path: Path) -> DiskInfo:
    probe = path
    while not probe.exists() and probe != probe.parent:
        probe = probe.parent
    usage = psutil.disk_usage(str(probe))
    return DiskInfo(str(path), usage.total, usage.free)


def cpu_info(root: Path = CGROUP_ROOT) -> CpuInfo:
    logical = os.cpu_count() or 1
    quota = cgroup_cpu_limit(root)
    usable = min(float(logical), quota) if quota else float(logical)
    return CpuInfo(logical, round(usable, 2), psutil.cpu_percent(interval=None))


_GPU_CACHE_TTL = 2.0
_gpu_cache_lock = Lock()
_gpu_cache_expires = 0.0
_gpu_cache_value: list[dict[str, Any]] = []


def clear_gpu_cache() -> None:
    """Clear the cached GPU device snapshot."""
    global _gpu_cache_expires, _gpu_cache_value
    with _gpu_cache_lock:
        _gpu_cache_expires = 0.0
        _gpu_cache_value = []


def _probe_gpu_devices() -> list[dict[str, Any]]:
    try:
        import pynvml
    except Exception:
        return []
    out: list[dict[str, Any]] = []
    try:
        pynvml.nvmlInit()
        try:
            count = pynvml.nvmlDeviceGetCount()
            for idx in range(count):
                handle = pynvml.nvmlDeviceGetHandleByIndex(idx)
                raw_name = pynvml.nvmlDeviceGetName(handle)
                name = (
                    raw_name.decode("utf-8", errors="replace")
                    if isinstance(raw_name, bytes)
                    else str(raw_name)
                )
                mem = pynvml.nvmlDeviceGetMemoryInfo(handle)
                out.append(
                    {
                        "index": idx,
                        "name": name,
                        "memory_total_bytes": int(mem.total),
                        "memory_free_bytes": int(mem.free),
                    }
                )
        finally:
            pynvml.nvmlShutdown()
    except Exception:
        return []
    return out


def gpu_devices(*, ttl: float = _GPU_CACHE_TTL) -> list[dict[str, Any]]:
    """Return available NVIDIA GPU info via pynvml without loading torch (cached for 2s)."""
    global _gpu_cache_expires, _gpu_cache_value
    now = time.monotonic()
    if ttl > 0:
        with _gpu_cache_lock:
            if now < _gpu_cache_expires:
                return [dict(item) for item in _gpu_cache_value]
    probed = _probe_gpu_devices()
    with _gpu_cache_lock:
        _gpu_cache_value = [dict(item) for item in probed]
        _gpu_cache_expires = time.monotonic() + max(0.0, ttl)
    return probed


def snapshot(data_dir: Path) -> dict[str, Any]:
    disk = disk_info(data_dir)
    return {
        "cpu": asdict(cpu_info()),
        "memory": asdict(memory_info()),
        "disk": {**asdict(disk), "free_ratio": round(disk.free_ratio, 4)},
    }
