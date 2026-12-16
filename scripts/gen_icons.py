"""Generate Ground Station SIQE Studio app icons for web and Tauri desktop targets."""

from __future__ import annotations

import math
import struct
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
WEB_PUBLIC = ROOT / "frontend" / "public"
TAURI_ICONS = ROOT / "desktop" / "src-tauri" / "icons"

BG = (10, 13, 18, 255)        # #0A0D12
PANEL = (23, 28, 37, 255)     # #171C25
BORDER = (52, 62, 79, 255)
GOLD = (230, 197, 143, 255)   # #E6C58F
GOLD_SOFT = (230, 197, 143, 42)
GOLD_MID = (230, 197, 143, 215)

FAVICON_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <title>SIQE Studio</title>
  <rect x="1" y="1" width="30" height="30" rx="7.5" fill="#0A0D12" stroke="#343E4F" stroke-width="1.2"/>
  <path d="M16 5L25.5 10.5V21.5L16 27L6.5 21.5V10.5Z" fill="#E6C58F" fill-opacity="0.1" stroke="#E6C58F" stroke-width="1.7" stroke-linejoin="round"/>
  <path d="M16 10.2L21 13.1V18.9L16 21.8L11 18.9V13.1Z" fill="#E6C58F" fill-opacity="0.9"/>
</svg>
"""


def _hex_points(cx: float, cy: float, radius: float) -> list[tuple[float, float]]:
    return [
        (
            cx + radius * math.cos(math.radians(-90 + 60 * i)),
            cy + radius * math.sin(math.radians(-90 + 60 * i)),
        )
        for i in range(6)
    ]


def render_icon(size: int, *, squircle: bool = True) -> Image.Image:
    """Render an anti-aliased Ground Station crystal icon at `size` x `size`."""
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")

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

    cx = cy = s / 2
    outer_r = s * (0.34 if squircle else 0.42)
    inner_r = s * (0.175 if squircle else 0.22)

    outer_pts = _hex_points(cx, cy, outer_r)
    draw.polygon(outer_pts, fill=GOLD_SOFT)
    stroke_w = max(2, round(s * (0.048 if squircle else 0.065)))
    draw.line([*outer_pts, outer_pts[0]], fill=GOLD, width=stroke_w, joint="curve")

    inner_pts = _hex_points(cx, cy, inner_r)
    draw.polygon(inner_pts, fill=GOLD_MID)

    return img.resize((size, size), Image.Resampling.LANCZOS)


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

    (WEB_PUBLIC / "favicon.svg").write_text(FAVICON_SVG, encoding="utf-8")
    render_icon(192).save(WEB_PUBLIC / "icon-192.png", format="PNG")
    render_icon(512).save(WEB_PUBLIC / "icon-512.png", format="PNG")
    render_icon(180).save(WEB_PUBLIC / "apple-touch-icon.png", format="PNG")

    render_icon(32).save(TAURI_ICONS / "32x32.png", format="PNG")
    render_icon(128).save(TAURI_ICONS / "128x128.png", format="PNG")
    render_icon(256).save(TAURI_ICONS / "128x128@2x.png", format="PNG")
    render_icon(512).save(TAURI_ICONS / "icon.png", format="PNG")
    render_icon(32, squircle=False).save(TAURI_ICONS / "tray.png", format="PNG")

    ico_base = render_icon(256)
    ico_base.save(
        TAURI_ICONS / "icon.ico",
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )

    import io

    icns_specs: list[tuple[bytes, int]] = [
        (b"ic07", 128),
        (b"ic08", 256),
        (b"ic09", 512),
        (b"ic10", 1024),
    ]
    chunks: list[tuple[bytes, bytes]] = []
    for chunk_type, px in icns_specs:
        buf = io.BytesIO()
        render_icon(px).save(buf, format="PNG")
        chunks.append((chunk_type, buf.getvalue()))
    write_icns(TAURI_ICONS / "icon.icns", chunks)
    print(f"Generated web icons in {WEB_PUBLIC} and Tauri icons in {TAURI_ICONS}")


if __name__ == "__main__":
    main()
