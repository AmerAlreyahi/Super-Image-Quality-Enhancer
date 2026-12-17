"""Generate Ground Station SIQE Studio app icons from docs/brand/siqe-logo.png."""

from __future__ import annotations

import io
import struct
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
LOGO_SRC = ROOT / "docs" / "brand" / "siqe-logo.png"
WEB_PUBLIC = ROOT / "frontend" / "public"
TAURI_ICONS = ROOT / "desktop" / "src-tauri" / "icons"

BG = (10, 13, 18, 255)      # #0A0D12
PANEL = (23, 28, 37, 255)   # #171C25
BORDER = (52, 62, 79, 255)


def _load_logo() -> Image.Image:
    logo = Image.open(LOGO_SRC).convert("RGBA")
    bbox = logo.getbbox()
    return logo.crop(bbox) if bbox else logo


def render_icon(size: int, *, squircle: bool = True, logo: Image.Image | None = None) -> Image.Image:
    """Render SIQE Studio's real logo onto a Ground Station squircle or transparent square."""
    src = logo or _load_logo()
    scale = 4
    s = size * scale
    canvas = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas, "RGBA")

    if squircle:
        pad = round(s * 0.04)
        rad = round(s * 0.22)
        draw.rounded_rectangle([pad, pad, s - pad - 1, s - pad - 1], radius=rad, fill=BG)
        inset = round(s * 0.065)
        draw.rounded_rectangle(
            [inset, inset, s - inset - 1, s - inset - 1],
            radius=round(rad * 0.88),
            fill=PANEL,
            outline=BORDER,
            width=max(2, round(s * 0.018)),
        )
        inner_box = round(s * 0.78)
    else:
        inner_box = round(s * 0.90)

    ratio = min(inner_box / max(1, src.width), inner_box / max(1, src.height))
    target_w = max(1, round(src.width * ratio))
    target_h = max(1, round(src.height * ratio))
    resized = src.resize((target_w, target_h), Image.Resampling.LANCZOS)
    x = (s - target_w) // 2
    y = (s - target_h) // 2
    canvas.alpha_composite(resized, (x, y))

    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def write_icns(path: Path, png_chunks: list[tuple[bytes, bytes]]) -> None:
    """Write a valid Apple .icns container using PNG-encoded icon chunks."""
    body = bytearray()
    for chunk_type, data in png_chunks:
        body.extend(chunk_type)
        body.extend(struct.pack(">I", len(data) + 8))
        body.extend(data)
    header = b"icns" + struct.pack(">I", len(body) + 8)
    path.write_bytes(header + bytes(body))


def main() -> None:
    WEB_PUBLIC.mkdir(parents=True, exist_ok=True)
    TAURI_ICONS.mkdir(parents=True, exist_ok=True)
    logo = _load_logo()

    render_icon(256, squircle=False, logo=logo).save(WEB_PUBLIC / "logo.png", format="PNG")
    render_icon(192, squircle=True, logo=logo).save(WEB_PUBLIC / "icon-192.png", format="PNG")
    render_icon(512, squircle=True, logo=logo).save(WEB_PUBLIC / "icon-512.png", format="PNG")
    render_icon(180, squircle=True, logo=logo).save(WEB_PUBLIC / "apple-touch-icon.png", format="PNG")

    render_icon(32, squircle=True, logo=logo).save(TAURI_ICONS / "32x32.png", format="PNG")
    render_icon(128, squircle=True, logo=logo).save(TAURI_ICONS / "128x128.png", format="PNG")
    render_icon(256, squircle=True, logo=logo).save(TAURI_ICONS / "128x128@2x.png", format="PNG")
    render_icon(512, squircle=True, logo=logo).save(TAURI_ICONS / "icon.png", format="PNG")
    render_icon(32, squircle=False, logo=logo).save(TAURI_ICONS / "tray.png", format="PNG")

    ico_base = render_icon(256, squircle=True, logo=logo)
    ico_base.save(
        TAURI_ICONS / "icon.ico",
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )

    icns_specs: list[tuple[bytes, int]] = [
        (b"ic07", 128),
        (b"ic08", 256),
        (b"ic09", 512),
        (b"ic10", 1024),
    ]
    chunks: list[tuple[bytes, bytes]] = []
    for chunk_type, px in icns_specs:
        buf = io.BytesIO()
        render_icon(px, squircle=True, logo=logo).save(buf, format="PNG")
        chunks.append((chunk_type, buf.getvalue()))
    write_icns(TAURI_ICONS / "icon.icns", chunks)
    print(f"Generated real-logo web icons in {WEB_PUBLIC} and Tauri icons in {TAURI_ICONS}")


if __name__ == "__main__":
    main()
