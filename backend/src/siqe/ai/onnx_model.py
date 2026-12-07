"""ONNX models on ONNX Runtime (CUDA when available, CPU fallback) as ``siqe.ai.tiling.Backend``."""

from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort

from siqe.core.config import get_settings
from siqe.core.errors import AppError
from siqe.system.resources import cpu_info


def select_ort_providers(device: str = "auto", *, tensorrt: bool = False) -> list[str]:
    """Choose ONNX Runtime execution providers in priority order with CPU fallback."""
    if device == "cpu":
        return ["CPUExecutionProvider"]
    available = set(ort.get_available_providers())
    providers: list[str] = []
    if tensorrt and "TensorrtExecutionProvider" in available:
        providers.append("TensorrtExecutionProvider")
    if "CUDAExecutionProvider" in available:
        providers.append("CUDAExecutionProvider")
    providers.append("CPUExecutionProvider")
    return providers


def session(
    path: Path,
    threads: int | None = None,
    *,
    device: str = "auto",
    tensorrt: bool | None = None,
) -> ort.InferenceSession:
    options = ort.SessionOptions()
    options.intra_op_num_threads = threads or max(1, int(cpu_info().usable_cores))
    options.inter_op_num_threads = 1
    options.log_severity_level = 3  # errors only; exported graphs often carry harmless warnings
    use_trt = get_settings().ort_tensorrt if tensorrt is None else tensorrt
    providers = select_ort_providers(device, tensorrt=use_trt)
    try:
        return ort.InferenceSession(str(path), options, providers=providers)
    except Exception as exc:  # onnxruntime raises its own exception types for bad graphs
        raise AppError(
            "model.load_failed",
            "ONNX Runtime couldn't load this model.",
            fix="Check that the file is a complete .onnx export (opset 13 or newer).",
        ) from exc


class OnnxBackend:
    """An image-to-image ONNX model with one N×C×H×W float input and one output.

    Inputs are 0..1; outputs are 0..1, or 0..255 with ``output_range=255``. Float16 exports get
    float16 inputs.
    """

    def __init__(
        self,
        path: Path,
        *,
        out_channels: int = 3,
        output_range: int = 1,
        threads: int | None = None,
        device: str = "auto",
    ) -> None:
        self._path = path
        self._threads = threads
        self.session = session(path, threads, device=device)
        first = self.session.get_inputs()[0]
        self.input = first.name
        self.dtype = np.float16 if first.type == "tensor(float16)" else np.float32
        self.output = self.session.get_outputs()[0].name
        self.out_channels = out_channels
        self.output_range = output_range
        active = set(self.session.get_providers())
        self.device: str = (
            "cuda" if ("CUDAExecutionProvider" in active or "TensorrtExecutionProvider" in active) else "cpu"
        )

    def forward(self, batch: np.ndarray) -> np.ndarray:
        (out,) = self.session.run([self.output], {self.input: np.ascontiguousarray(batch, self.dtype)})
        out = np.asarray(out, np.float32)[:, : self.out_channels]
        if self.output_range != 1:
            out = out / np.float32(self.output_range)
        return np.asarray(np.clip(out, 0.0, 1.0), np.float32)

    def to_cpu(self) -> None:
        if self.device != "cpu":
            self.session = session(self._path, self._threads, device="cpu")
            self.device = "cpu"

    def release(self) -> None:
        return None


@dataclass(frozen=True)
class OnnxIO:
    name: str
    shape: tuple[int | str | None, ...]
    type: str


def describe(sess: ort.InferenceSession) -> tuple[list[OnnxIO], list[OnnxIO]]:
    def io(items: Any) -> list[OnnxIO]:
        return [OnnxIO(i.name, tuple(i.shape), i.type) for i in items]

    return io(sess.get_inputs()), io(sess.get_outputs())
