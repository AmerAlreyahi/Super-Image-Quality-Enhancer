"""Deterministic CPU/numpy fake AI outputs for ``SIQE_FAKE_MODELS=1`` CI testing."""

import asyncio
import hashlib
import time
from pathlib import Path
from typing import Any

import numpy as np

from siqe.core.config import get_settings
from siqe.imaging.export import _save_kwargs
from siqe.imaging.formats import OUTPUT_FORMATS, FormatSpec, OutputFormat
from siqe.imaging.io import open_image
from siqe.imaging.working import to_working
from siqe.storage.v1 import v1_output_dir

_FAKE_TAG_POOL = ("landscape", "portrait", "outdoor", "sunset", "beach", "architecture", "urban", "night")


def fake_vectors(keys: list[bytes], *, dims: int = 512) -> np.ndarray:
    """Return unit-normalized deterministic float32 vectors seeded by each key's SHA-256."""
    if not keys:
        return np.zeros((0, dims), dtype=np.float32)
    rows: list[np.ndarray] = []
    for key in keys:
        seed = int.from_bytes(hashlib.sha256(key).digest()[:8], "little")
        rng = np.random.default_rng(seed)
        vec = rng.normal(size=dims).astype(np.float32)
        norm = float(np.linalg.norm(vec))
        rows.append(vec / max(norm, 1e-12))
    return np.stack(rows)


def fake_text_bias(*, dims: int = 512) -> np.ndarray:
    return np.asarray(fake_vectors([b"siqe-fake-clip-bias"], dims=dims)[0], dtype=np.float32)


def fake_tags(key: bytes, *, count: int = 3) -> list[dict[str, Any]]:
    digest = hashlib.sha256(key).digest()
    out: list[dict[str, Any]] = []
    used: set[str] = set()
    for i in range(len(_FAKE_TAG_POOL)):
        tag = _FAKE_TAG_POOL[(digest[i] + i) % len(_FAKE_TAG_POOL)]
        if tag in used:
            continue
        used.add(tag)
        score = round(0.45 - 0.08 * len(out), 4)
        out.append({"tag": tag, "score": score})
        if len(out) >= count:
            break
    return out


def fake_faces(key: bytes) -> list[dict[str, Any]]:
    digest = hashlib.sha256(key).digest()
    cx = 0.35 + (digest[0] / 255.0) * 0.3
    cy = 0.28 + (digest[1] / 255.0) * 0.25
    return [
        {
            "box": [round(cx - 0.08, 4), round(cy - 0.1, 4), 0.16, 0.2],
            "score": 0.99,
            "landmarks": [
                [round(cx - 0.03, 4), round(cy - 0.03, 4)],
                [round(cx + 0.03, 4), round(cy - 0.03, 4)],
                [round(cx, 4), round(cy, 4)],
                [round(cx - 0.025, 4), round(cy + 0.04, 4)],
                [round(cx + 0.025, 4), round(cy + 0.04, 4)],
            ],
        }
    ]


def _resolve_output_format(output_format: str) -> tuple[OutputFormat, FormatSpec]:
    fmt: OutputFormat = output_format if output_format in OUTPUT_FORMATS else "png"
    return fmt, OUTPUT_FORMATS[fmt]


def _render_fake_image(
    src: Path,
    out_file: Path,
    *,
    scale: int,
    output_format: str,
    strip_metadata: bool,
    limit: int | None,
) -> tuple[int, int, str, int]:
    fmt, fmt_spec = _resolve_output_format(output_format)
    img = open_image(src, max_megapixels=limit)
    work = to_working(img)
    out = work.rgb if scale <= 1 else work.rgb.resize(scale, kernel="lanczos3")
    if work.alpha is not None:
        alpha = work.alpha if scale <= 1 else work.alpha.resize(scale, kernel="lanczos3")
        alpha = alpha.crop(0, 0, out.width, out.height)
        out = out.bandjoin(alpha)
    peak = 65535.0 if (work.depth == 16 and fmt_spec.sixteen_bit) else 255.0
    cast_type = "ushort" if peak == 65535.0 else "uchar"
    encoded = (out.clamp(min=0.0, max=1.0) * peak).rint().cast(cast_type)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    staging = out_file.with_name(f".{out_file.name}.part{fmt_spec.extension}")
    megapixels = (int(encoded.width) * int(encoded.height)) / 1e6
    kwargs = _save_kwargs(fmt, 92, strip_metadata, megapixels)
    encoded.write_to_file(str(staging), **kwargs)
    staging.replace(out_file)

    digest = hashlib.sha256()
    with out_file.open("rb") as f:
        while chunk := f.read(1024 * 1024):
            digest.update(chunk)
    return int(encoded.width), int(encoded.height), f"sha256:{digest.hexdigest()}", out_file.stat().st_size


async def fake_v1_run(
    job_id: str, request: Any, *, spec: Any, settings_override: Any = None
) -> dict[str, Any]:
    """Produce a real scaled/encoded output image without loading ML weights."""
    settings = settings_override or get_settings()
    t0 = time.monotonic()
    scale = int(getattr(spec, "scale", 1))
    task = str(getattr(spec, "task", "upscale"))
    model_id = str(getattr(spec, "id", request.model_id))
    model_ver = f"sha256:{spec.weights.sha256[:12]}" if getattr(spec, "files", None) else "fake"

    _, fmt_spec = _resolve_output_format(request.output_format)
    out_dir = v1_output_dir(settings.data_dir, job_id)
    filename = f"result{fmt_spec.extension}"
    out_path = out_dir / filename

    w, h, sha, nbytes = await asyncio.to_thread(
        _render_fake_image,
        Path(request.input_path),
        out_path,
        scale=scale,
        output_format=request.output_format,
        strip_metadata=bool(request.strip_metadata),
        limit=settings.max_output_megapixels,
    )
    media_type = f"image/{'jpeg' if fmt_spec.name == 'jpeg' else fmt_spec.name}"
    return {
        "outputs": [
            {
                "name": filename,
                "media_type": media_type,
                "bytes": nbytes,
                "sha256": sha,
                "width": w,
                "height": h,
            }
        ],
        "provenance": {
            "task": task,
            "model": model_id,
            "model_version": model_ver,
            "params": {"restore_faces": bool(request.restore_faces)},
            "device": "fake",
            "seconds": round(time.monotonic() - t0, 3),
            "fallbacks": [],
            "siqe_version": settings.version,
        },
        "client": {"ref": request.client_ref} if request.client_ref else None,
    }
