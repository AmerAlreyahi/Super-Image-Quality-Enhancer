"""Face detection helpers (RetinaFace from GFPGAN v1.4)."""

from collections.abc import Callable
from pathlib import Path

import numpy as np

from siqe.ai.manifest import FACE_MODEL_ID
from siqe.ai.oom import run_with_halving
from siqe.ai.registry import files_present, get_spec
from siqe.imaging.io import open_image

DETECT_SIDE = 1280
# Faces smaller than this, in pixels at the detection size, are background crowd and ignored.
MIN_FACE = 20
UNREADABLE = -1

Detect = Callable[[np.ndarray], list[tuple[float, np.ndarray, np.ndarray]]]


def detector_ready() -> bool:
    return files_present(get_spec(FACE_MODEL_ID))


def count(detect: Detect, preview: Path) -> int:
    """Faces in one image. Blocking; halves the detection size if the GPU runs out of memory."""
    image = open_image(preview)
    if image.hasalpha():
        image = image.flatten(background=[255, 255, 255])
    image = image.colourspace("srgb").extract_band(0, n=3).cast("uchar")

    def at(side: int) -> int:
        scale = min(1.0, side / max(image.width, image.height))
        small = image.resize(scale) if scale < 1 else image
        pixels = np.asarray(small.numpy(), np.uint8).reshape(small.height, small.width, 3)
        found = detect(pixels)
        smallest = MIN_FACE * (small.width / min(image.width, DETECT_SIDE))
        return sum(1 for _, box, _ in found if min(box[2] - box[0], box[3] - box[1]) >= smallest)

    faces, _ = run_with_halving(at, DETECT_SIDE, minimum=320)
    return faces
