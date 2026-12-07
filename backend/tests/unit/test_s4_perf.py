from pathlib import Path
from typing import Any

import numpy as np
import pytest

from siqe.ai import onnx_model
from siqe.ai.pool import ModelPool
from siqe.ai.tiling import Rect, TileSettings, run_tiled


def test_select_ort_providers_order_and_fallbacks(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        onnx_model.ort,
        "get_available_providers",
        lambda: ["TensorrtExecutionProvider", "CUDAExecutionProvider", "CPUExecutionProvider"],
    )
    assert onnx_model.select_ort_providers("cpu") == ["CPUExecutionProvider"]
    assert onnx_model.select_ort_providers("auto", tensorrt=False) == [
        "CUDAExecutionProvider",
        "CPUExecutionProvider",
    ]
    assert onnx_model.select_ort_providers("auto", tensorrt=True) == [
        "TensorrtExecutionProvider",
        "CUDAExecutionProvider",
        "CPUExecutionProvider",
    ]

    monkeypatch.setattr(onnx_model.ort, "get_available_providers", lambda: ["CPUExecutionProvider"])
    assert onnx_model.select_ort_providers("auto", tensorrt=True) == ["CPUExecutionProvider"]


def test_onnx_backend_to_cpu_rebuilds_session(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    calls: list[str] = []

    class FakeIO:
        def __init__(self, name: str, typ: str = "tensor(float)") -> None:
            self.name = name
            self.shape = (1, 3, 64, 64)
            self.type = typ

    class FakeSession:
        def __init__(self, dev: str) -> None:
            self._dev = dev

        def get_providers(self) -> list[str]:
            return (
                ["CUDAExecutionProvider", "CPUExecutionProvider"]
                if self._dev != "cpu"
                else ["CPUExecutionProvider"]
            )

        def get_inputs(self) -> list[FakeIO]:
            return [FakeIO("input")]

        def get_outputs(self) -> list[FakeIO]:
            return [FakeIO("output")]

        def run(self, _out: Any, _inp: Any) -> list[np.ndarray]:
            return [np.zeros((1, 3, 64, 64), dtype=np.float32)]

    def fake_session(
        _path: Path, _threads: int | None = None, *, device: str = "auto", **_kw: Any
    ) -> FakeSession:
        calls.append(device)
        return FakeSession(device)

    monkeypatch.setattr(onnx_model, "session", fake_session)
    backend = onnx_model.OnnxBackend(tmp_path / "model.onnx", device="auto")
    assert backend.device == "cuda"
    backend.to_cpu()
    assert backend.device == "cpu"
    assert calls == ["auto", "cpu"]


def test_model_pool_lru_and_eviction() -> None:
    evicted: list[str] = []
    loads: list[str] = []
    pool: ModelPool[str] = ModelPool(max_models=2, max_bytes=100)

    def make_loader(name: str) -> Any:
        def _load() -> str:
            loads.append(name)
            return name

        return _load

    assert pool.get_or_load("a", make_loader("a"), size_bytes=60, on_evict=evicted.append) == "a"
    assert pool.get_or_load("b", make_loader("b"), size_bytes=40, on_evict=evicted.append) == "b"
    # Touch "a" so "b" becomes LRU
    assert pool.get_or_load("a", make_loader("a"), size_bytes=60, on_evict=evicted.append) == "a"
    # Adding "c" evicts "b" (both count=3 > 2 and bytes=140 > 100)
    assert pool.get_or_load("c", make_loader("c"), size_bytes=40, on_evict=evicted.append) == "c"

    assert evicted == ["b"]
    assert loads == ["a", "b", "c"]
    stats = pool.stats()
    assert stats["hits"] == 1
    assert stats["misses"] == 3
    assert stats["evictions"] == 1
    assert stats["resident"] == 2

    pool.clear(on_evict=evicted.append)
    assert set(evicted) == {"a", "b", "c"}
    assert pool.stats()["resident"] == 0


def test_run_tiled_prefetch_matches_sequential_and_handles_oom() -> None:
    rng = np.random.default_rng(7)
    src = rng.random((150, 150, 3), dtype=np.float32)

    class IdentityBackend:
        def __init__(self, *, fail_once: bool = False) -> None:
            self.device = "cuda"
            self.fail_once = fail_once
            self.calls = 0

        def forward(self, batch: np.ndarray) -> np.ndarray:
            self.calls += 1
            if self.fail_once:
                self.fail_once = False
                raise RuntimeError("CUDA out of memory")
            return batch.copy()

        def to_cpu(self) -> None:
            self.device = "cpu"

        def release(self) -> None:
            return None

    def run(prefetch: bool, *, fail_once: bool = False) -> np.ndarray:
        out = np.zeros_like(src)

        def read(rect: Rect) -> np.ndarray:
            return src[rect.y : rect.y + rect.h, rect.x : rect.x + rect.w].copy()

        def write(core: Rect, tile: np.ndarray) -> None:
            out[core.y : core.y + core.h, core.x : core.x + core.w] = tile

        run_tiled(
            width=150,
            height=150,
            scale=1,
            read=read,
            write=write,
            backend=IdentityBackend(fail_once=fail_once),
            settings=TileSettings(tile=64, batch=2, context=8, multiple=8),
            prefetch=prefetch,
        )
        return out

    seq = run(prefetch=False)
    pipelined = run(prefetch=True)
    oom_recovered = run(prefetch=True, fail_once=True)

    np.testing.assert_allclose(pipelined, src, atol=1e-6)
    np.testing.assert_array_equal(seq, pipelined)
    np.testing.assert_array_equal(seq, oom_recovered)
