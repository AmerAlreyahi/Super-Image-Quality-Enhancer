"""Ready-made flows to start from. Each is an ordinary flow document; using one makes a copy."""

from dataclasses import dataclass
from typing import Any

from siqe.flows.document import FlowDocument, check


@dataclass(frozen=True)
class Recipe:
    id: str
    name: str
    summary: str
    ai: bool
    document: dict[str, Any]


def _doc(
    nodes: list[tuple[str, str, dict[str, Any], float, float]], edges: list[tuple[str, str, str]]
) -> dict[str, Any]:
    return {
        "version": 1,
        "nodes": [{"id": i, "type": t, "params": p, "position": {"x": x, "y": y}} for i, t, p, x, y in nodes],
        "edges": [{"source": s, "target": t, "port": port} for s, t, port in edges],
    }


RECIPES: tuple[Recipe, ...] = (
    Recipe(
        "wallpapers",
        "Wallpaper pipeline",
        "Makes desktop wallpapers from landscape photos (upscaling small ones) "
        "and phone wallpapers from the rest.",
        True,
        _doc(
            [
                ("in", "input", {}, 0, 160),
                (
                    "wide",
                    "condition",
                    {
                        "rules": {
                            "match": "all",
                            "rules": [{"field": "orientation", "op": "is", "value": "landscape"}],
                        }
                    },
                    240,
                    160,
                ),
                (
                    "small",
                    "condition",
                    {"rules": {"match": "all", "rules": [{"field": "width", "op": "lte", "value": 1920}]}},
                    480,
                    40,
                ),
                ("up", "upscale", {"model": "realesr-general-x4v3"}, 720, 0),
                ("desk", "resize", {"mode": "longest", "size": 3840}, 960, 60),
                (
                    "desk_out",
                    "export",
                    {"format": "webp", "quality": 86, "folder": "desktop", "name": "{name}"},
                    1200,
                    60,
                ),
                ("phone", "crop", {"aspect": "9:19.5", "focus": "attention"}, 480, 300),
                ("phone_size", "resize", {"mode": "height", "size": 2532}, 720, 300),
                (
                    "phone_out",
                    "export",
                    {"format": "webp", "quality": 86, "folder": "phone", "name": "{name}"},
                    960,
                    300,
                ),
            ],
            [
                ("in", "wide", "out"),
                ("wide", "small", "yes"),
                ("small", "up", "yes"),
                ("up", "desk", "out"),
                ("small", "desk", "no"),
                ("desk", "desk_out", "out"),
                ("wide", "phone", "no"),
                ("phone", "phone_size", "out"),
                ("phone_size", "phone_out", "out"),
            ],
        ),
    ),
    Recipe(
        "product-shots",
        "Product shots",
        "Cuts out the product, trims the edges and centres it on a white square.",
        True,
        _doc(
            [
                ("in", "input", {}, 0, 80),
                ("cut", "remove_background", {"model": "isnet-general"}, 220, 80),
                ("trim", "trim", {"margin": 0}, 440, 80),
                ("square", "canvas", {"aspect": "1:1", "color": "#ffffff", "padding": 8}, 660, 80),
                (
                    "out",
                    "export",
                    {
                        "format": "jpeg",
                        "quality": 92,
                        "max_side": 2000,
                        "folder": "products",
                        "name": "{name}",
                    },
                    880,
                    80,
                ),
            ],
            [
                ("in", "cut", "out"),
                ("cut", "trim", "out"),
                ("trim", "square", "out"),
                ("square", "out", "out"),
            ],
        ),
    ),
    Recipe(
        "web-gallery",
        "Web gallery",
        "Resizes to 2,048 px, adds a watermark and exports small WebP files without camera data or location.",
        False,
        _doc(
            [
                ("in", "input", {}, 0, 80),
                ("size", "resize", {"mode": "longest", "size": 2048}, 220, 80),
                ("mark", "watermark", {"text": "© Your name", "position": "bottom-right"}, 440, 80),
                (
                    "out",
                    "export",
                    {"format": "webp", "quality": 85, "target_kb": 500, "name": "{name}"},
                    660,
                    80,
                ),
            ],
            [
                ("in", "size", "out"),
                ("size", "mark", "out"),
                ("mark", "out", "out"),
            ],
        ),
    ),
    Recipe(
        "restore-old-photos",
        "Restore old photos",
        "Removes noise, restores faces, upscales ×4 and exports as PNG.",
        True,
        _doc(
            [
                ("in", "input", {}, 0, 80),
                ("clean", "denoise", {"model": "scunet-real-psnr"}, 220, 80),
                ("faces", "restore_faces", {"model": "gfpgan-v1.4"}, 440, 80),
                ("up", "upscale", {"model": "realesrgan-x4plus"}, 660, 80),
                ("out", "export", {"format": "png", "folder": "restored", "name": "{name}"}, 900, 80),
            ],
            [
                ("in", "clean", "out"),
                ("clean", "faces", "out"),
                ("faces", "up", "out"),
                ("up", "out", "out"),
            ],
        ),
    ),
    Recipe(
        "colorize-archive",
        "Colorize & restore archive",
        "Cleans noise from black-and-white scans, adds natural colour, restores faces, "
        "and exports lossless PNGs.",
        True,
        _doc(
            [
                ("in", "input", {}, 48, 192),
                ("clean", "denoise", {"model": "scunet-real-psnr"}, 328, 192),
                ("color", "colorize", {"model": "siggraph17-colorize"}, 608, 192),
                ("faces", "restore_faces", {"model": "gfpgan-v1.4"}, 888, 192),
                ("out", "export", {"format": "png", "folder": "colorized", "name": "{name}"}, 1168, 192),
            ],
            [
                ("in", "clean", "out"),
                ("clean", "color", "out"),
                ("color", "faces", "out"),
                ("faces", "out", "out"),
            ],
        ),
    ),
    Recipe(
        "social-pack",
        "Social media pack",
        "Creates square, portrait, and vertical story crops from each photo in parallel subfolders.",
        False,
        _doc(
            [
                ("in", "input", {}, 48, 224),
                ("crop_sq", "crop", {"aspect": "1:1", "focus": "attention"}, 328, 80),
                ("size_sq", "resize", {"mode": "longest", "size": 1080}, 608, 80),
                (
                    "out_sq",
                    "export",
                    {"format": "jpeg", "quality": 88, "folder": "square", "name": "{name}"},
                    888,
                    80,
                ),
                ("crop_45", "crop", {"aspect": "4:5", "focus": "attention"}, 328, 224),
                ("size_45", "resize", {"mode": "longest", "size": 1350}, 608, 224),
                (
                    "out_45",
                    "export",
                    {"format": "jpeg", "quality": 88, "folder": "portrait", "name": "{name}"},
                    888,
                    224,
                ),
                ("crop_916", "crop", {"aspect": "9:16", "focus": "attention"}, 328, 368),
                ("size_916", "resize", {"mode": "longest", "size": 1920}, 608, 368),
                (
                    "out_916",
                    "export",
                    {"format": "jpeg", "quality": 88, "folder": "story", "name": "{name}"},
                    888,
                    368,
                ),
            ],
            [
                ("in", "crop_sq", "out"),
                ("crop_sq", "size_sq", "out"),
                ("size_sq", "out_sq", "out"),
                ("in", "crop_45", "out"),
                ("crop_45", "size_45", "out"),
                ("size_45", "out_45", "out"),
                ("in", "crop_916", "out"),
                ("crop_916", "size_916", "out"),
                ("size_916", "out_916", "out"),
            ],
        ),
    ),
    Recipe(
        "deblur-sharpen",
        "Fix shaky photos",
        "Removes camera shake with NAFNet, upscales ×2, adds gentle contrast, and exports crisp JPEGs.",
        True,
        _doc(
            [
                ("in", "input", {}, 48, 192),
                ("deblur", "deblur", {"model": "nafnet-deblur"}, 328, 192),
                ("up", "upscale", {"model": "realesrgan-x2plus"}, 608, 192),
                ("tone", "adjust", {"ops": [{"id": "contrast", "params": {"amount": 10}}]}, 888, 192),
                (
                    "out",
                    "export",
                    {"format": "jpeg", "quality": 92, "folder": "deblurred", "name": "{name}"},
                    1168,
                    192,
                ),
            ],
            [
                ("in", "deblur", "out"),
                ("deblur", "up", "out"),
                ("up", "tone", "out"),
                ("tone", "out", "out"),
            ],
        ),
    ),
    Recipe(
        "portrait-studio",
        "Portrait studio",
        "Restores facial details, frames a 4:5 portrait keeping the subject in focus, "
        "and exports for sharing.",
        True,
        _doc(
            [
                ("in", "input", {}, 48, 192),
                ("faces", "restore_faces", {"model": "gfpgan-v1.4"}, 328, 192),
                ("frame", "crop", {"aspect": "4:5", "focus": "attention"}, 608, 192),
                ("size", "resize", {"mode": "longest", "size": 2048}, 888, 192),
                (
                    "out",
                    "export",
                    {"format": "jpeg", "quality": 92, "folder": "portraits", "name": "{name}"},
                    1168,
                    192,
                ),
            ],
            [
                ("in", "faces", "out"),
                ("faces", "frame", "out"),
                ("frame", "size", "out"),
                ("size", "out", "out"),
            ],
        ),
    ),
    Recipe(
        "transparent-stickers",
        "Transparent stickers",
        "Cuts out subjects cleanly, trims extra empty space with a 12 px margin, and saves transparent PNGs.",
        True,
        _doc(
            [
                ("in", "input", {}, 48, 192),
                ("cut", "remove_background", {"model": "isnet-general"}, 328, 192),
                ("trim", "trim", {"margin": 12}, 608, 192),
                ("size", "resize", {"mode": "longest", "size": 1024}, 888, 192),
                ("out", "export", {"format": "png", "folder": "stickers", "name": "{name}"}, 1168, 192),
            ],
            [
                ("in", "cut", "out"),
                ("cut", "trim", "out"),
                ("trim", "size", "out"),
                ("size", "out", "out"),
            ],
        ),
    ),
    Recipe(
        "print-master",
        "Print-ready upscale",
        "Upscales images narrower than 2,400 px by ×4 before exporting 16-bit-ready archival TIFF files.",
        True,
        _doc(
            [
                ("in", "input", {}, 48, 192),
                (
                    "small",
                    "condition",
                    {"rules": {"match": "all", "rules": [{"field": "width", "op": "lte", "value": 2400}]}},
                    328,
                    192,
                ),
                ("up", "upscale", {"model": "realesrgan-x4plus"}, 608, 96),
                ("out", "export", {"format": "tiff", "folder": "print", "name": "{name}"}, 888, 192),
            ],
            [
                ("in", "small", "out"),
                ("small", "up", "yes"),
                ("up", "out", "out"),
                ("small", "out", "no"),
            ],
        ),
    ),
)

RECIPES_BY_ID = {r.id: r for r in RECIPES}


def validated(recipe: Recipe) -> dict[str, Any]:
    doc, problems = check(FlowDocument.model_validate(recipe.document))
    if problems:
        raise ValueError(f"recipe {recipe.id}: {problems[0].message}")
    return doc.model_dump()
