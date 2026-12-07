"""Ready-made Forge models to start from."""

from dataclasses import dataclass
from itertools import pairwise
from typing import Any

from siqe.forge.graph import ForgeGraph


@dataclass(frozen=True)
class Template:
    id: str
    name: str
    summary: str
    graph: dict[str, Any]


def _graph(
    blocks: list[tuple[str, str, dict[str, Any], int, int]], links: list[tuple[str, str]]
) -> dict[str, Any]:
    return ForgeGraph.model_validate(
        {
            "blocks": [
                {"id": i, "type": t, "params": p, "position": {"x": x, "y": y}} for i, t, p, x, y in blocks
            ],
            "links": [{"source": s, "target": t} for s, t in links],
        }
    ).model_dump()


def _chain(blocks: list[tuple[str, str, dict[str, Any], int, int]]) -> dict[str, Any]:
    return _graph(blocks, [(a[0], b[0]) for a, b in pairwise(blocks)])


TEMPLATES: tuple[Template, ...] = (
    Template(
        "siqe-classic",
        "SIQE Classic",
        "Your original model: two residual dense blocks on brightness, then ×3 depth-to-space. "
        "357k parameters.",
        _chain(
            [
                ("in", "input", {"color": "y"}, 0, 120),
                ("entry", "conv", {"filters": 64, "kernel": "5", "act": "relu"}, 200, 120),
                ("block1", "rdb", {"channels": 64, "layers": 3}, 400, 120),
                ("block2", "rdb", {"channels": 32, "layers": 3}, 600, 120),
                ("tail", "conv", {"filters": 9, "kernel": "3", "act": "relu"}, 800, 120),
                ("shuffle", "d2s", {"factor": "3"}, 1000, 120),
                ("out", "output", {}, 1200, 120),
            ]
        ),
    ),
    Template(
        "espcn",
        "ESPCN",
        "The classic fast upscaler: three convolutions, then depth-to-space. Tiny and quick to train.",
        _chain(
            [
                ("in", "input", {"color": "y"}, 0, 120),
                ("c1", "conv", {"filters": 64, "kernel": "5", "act": "tanh"}, 200, 120),
                ("c2", "conv", {"filters": 32, "kernel": "3", "act": "tanh"}, 400, 120),
                ("c3", "conv", {"filters": 9, "kernel": "3", "act": "none"}, 600, 120),
                ("shuffle", "d2s", {"factor": "3"}, 800, 120),
                ("out", "output", {}, 1000, 120),
            ]
        ),
    ),
    Template(
        "edsr-lite",
        "EDSR-lite",
        "Residual blocks with a long skip, then ×2 depth-to-space, in colour. A strong baseline.",
        _graph(
            [
                ("in", "input", {"color": "rgb"}, 0, 120),
                ("head", "conv", {"filters": 64, "kernel": "3", "act": "none"}, 200, 120),
                ("body", "res", {"blocks": 8, "res_scale": 1.0}, 400, 40),
                ("body_end", "conv", {"filters": 64, "kernel": "3", "act": "none"}, 600, 40),
                ("skip", "add", {}, 800, 120),
                ("expand", "conv", {"filters": 256, "kernel": "3", "act": "none"}, 1000, 120),
                ("shuffle", "d2s", {"factor": "2"}, 1200, 120),
                ("tail", "conv", {"filters": 3, "kernel": "3", "act": "none"}, 1400, 120),
                ("out", "output", {}, 1600, 120),
            ],
            [
                ("in", "head"),
                ("head", "body"),
                ("body", "body_end"),
                ("body_end", "skip"),
                ("head", "skip"),
                ("skip", "expand"),
                ("expand", "shuffle"),
                ("shuffle", "tail"),
                ("tail", "out"),
            ],
        ),
    ),
    Template(
        "residual-x4",
        "Bicubic plus detail ×4",
        "Learns only what bicubic enlargement misses: a small network's output is added to a bicubic copy.",
        _graph(
            [
                ("in", "input", {"color": "rgb"}, 0, 160),
                ("bicubic", "upsample", {"factor": "4", "mode": "bicubic"}, 600, 300),
                ("head", "conv", {"filters": 48, "kernel": "3", "act": "prelu"}, 200, 40),
                ("body", "res", {"blocks": 4, "res_scale": 1.0}, 400, 40),
                ("attend", "attention", {"reduction": "8"}, 600, 40),
                ("expand", "conv", {"filters": 48, "kernel": "3", "act": "none"}, 800, 40),
                ("shuffle", "d2s", {"factor": "4"}, 1000, 40),
                ("sum", "add", {}, 1200, 160),
                ("out", "output", {}, 1400, 160),
            ],
            [
                ("in", "head"),
                ("head", "body"),
                ("body", "attend"),
                ("attend", "expand"),
                ("expand", "shuffle"),
                ("shuffle", "sum"),
                ("in", "bicubic"),
                ("bicubic", "sum"),
                ("sum", "out"),
            ],
        ),
    ),
    Template(
        "unet-denoise",
        "U-Net denoiser",
        "Same size in and out: goes down to see more context, comes back up, and adds the input back.",
        _graph(
            [
                ("in", "input", {"color": "rgb"}, 0, 160),
                ("enc", "conv", {"filters": 32, "kernel": "3", "act": "relu"}, 200, 160),
                ("down", "down", {"filters": 64, "act": "relu"}, 400, 40),
                ("mid", "conv", {"filters": 64, "kernel": "3", "act": "relu"}, 600, 40),
                ("up", "up", {"filters": 32, "act": "relu"}, 800, 40),
                ("join", "concat", {}, 1000, 160),
                ("dec", "conv", {"filters": 32, "kernel": "3", "act": "relu"}, 1200, 160),
                ("tail", "conv", {"filters": 3, "kernel": "3", "act": "none"}, 1400, 160),
                ("residual", "add", {}, 1600, 300),
                ("out", "output", {}, 1800, 300),
            ],
            [
                ("in", "enc"),
                ("enc", "down"),
                ("down", "mid"),
                ("mid", "up"),
                ("enc", "join"),
                ("up", "join"),
                ("join", "dec"),
                ("dec", "tail"),
                ("tail", "residual"),
                ("in", "residual"),
                ("residual", "out"),
            ],
        ),
    ),
    Template(
        "srcnn",
        "SRCNN ×2",
        "Lightweight 3-layer baseline after bicubic ×2 enlargement: mixes 9×9, 1×1, and 5×5 kernels.",
        _chain(
            [
                ("in", "input", {"color": "rgb"}, 48, 192),
                ("up", "upsample", {"factor": "2", "mode": "bicubic"}, 320, 192),
                ("patch", "conv", {"filters": 64, "kernel": "9", "act": "relu"}, 592, 192),
                ("map", "conv", {"filters": 32, "kernel": "1", "act": "relu"}, 864, 192),
                ("recon", "conv", {"filters": 3, "kernel": "5", "act": "none"}, 1136, 192),
                ("out", "output", {}, 1408, 192),
            ]
        ),
    ),
    Template(
        "rcan-lite",
        "RCAN-lite ×4",
        "Dual residual groups with channel attention and two ×2 pixel-shuffle stages for crisp ×4 detail.",
        _graph(
            [
                ("in", "input", {"color": "rgb"}, 48, 192),
                ("head", "conv", {"filters": 64, "kernel": "3", "act": "none"}, 320, 192),
                ("rg1", "res", {"blocks": 6, "res_scale": 0.2}, 592, 96),
                ("ca1", "attention", {"reduction": "16"}, 864, 96),
                ("rg2", "res", {"blocks": 6, "res_scale": 0.2}, 1136, 96),
                ("ca2", "attention", {"reduction": "16"}, 1408, 96),
                ("body_end", "conv", {"filters": 64, "kernel": "3", "act": "none"}, 1680, 96),
                ("skip", "add", {}, 1952, 192),
                ("expand1", "conv", {"filters": 256, "kernel": "3", "act": "none"}, 2224, 192),
                ("up1", "d2s", {"factor": "2"}, 2496, 192),
                ("expand2", "conv", {"filters": 256, "kernel": "3", "act": "none"}, 2768, 192),
                ("up2", "d2s", {"factor": "2"}, 3040, 192),
                ("tail", "conv", {"filters": 3, "kernel": "3", "act": "none"}, 3312, 192),
                ("out", "output", {}, 3584, 192),
            ],
            [
                ("in", "head"),
                ("head", "rg1"),
                ("rg1", "ca1"),
                ("ca1", "rg2"),
                ("rg2", "ca2"),
                ("ca2", "body_end"),
                ("head", "skip"),
                ("body_end", "skip"),
                ("skip", "expand1"),
                ("expand1", "up1"),
                ("up1", "expand2"),
                ("expand2", "up2"),
                ("up2", "tail"),
                ("tail", "out"),
            ],
        ),
    ),
    Template(
        "rdn-rgb-x2",
        "RDN-lite ×2 (RGB)",
        "Three dense residual blocks fused by Concat + 1×1 conv, shallow skip, and ×2 colour upscaler.",
        _graph(
            [
                ("in", "input", {"color": "rgb"}, 48, 192),
                ("s1", "conv", {"filters": 48, "kernel": "3", "act": "none"}, 320, 192),
                ("s2", "conv", {"filters": 48, "kernel": "3", "act": "none"}, 592, 96),
                ("rdb1", "rdb", {"channels": 48, "layers": 4}, 864, 96),
                ("rdb2", "rdb", {"channels": 48, "layers": 4}, 1136, 96),
                ("rdb3", "rdb", {"channels": 48, "layers": 4}, 1408, 96),
                ("fuse_cat", "concat", {}, 1680, 96),
                ("fuse_1x1", "conv", {"filters": 48, "kernel": "1", "act": "none"}, 1952, 96),
                ("fuse_3x3", "conv", {"filters": 48, "kernel": "3", "act": "none"}, 2224, 96),
                ("skip", "add", {}, 2496, 192),
                ("expand", "conv", {"filters": 192, "kernel": "3", "act": "none"}, 2768, 192),
                ("shuffle", "d2s", {"factor": "2"}, 3040, 192),
                ("tail", "conv", {"filters": 3, "kernel": "3", "act": "none"}, 3312, 192),
                ("out", "output", {}, 3584, 192),
            ],
            [
                ("in", "s1"),
                ("s1", "s2"),
                ("s2", "rdb1"),
                ("rdb1", "rdb2"),
                ("rdb2", "rdb3"),
                ("rdb1", "fuse_cat"),
                ("rdb2", "fuse_cat"),
                ("rdb3", "fuse_cat"),
                ("fuse_cat", "fuse_1x1"),
                ("fuse_1x1", "fuse_3x3"),
                ("s1", "skip"),
                ("fuse_3x3", "skip"),
                ("skip", "expand"),
                ("expand", "shuffle"),
                ("shuffle", "tail"),
                ("tail", "out"),
            ],
        ),
    ),
    Template(
        "unet-deep-restore",
        "Deep U-Net restorer",
        "Two-scale encoder-decoder with residual attention bottleneck and skip connections for denoising.",
        _graph(
            [
                ("in", "input", {"color": "rgb"}, 48, 288),
                ("enc1", "conv", {"filters": 32, "kernel": "3", "act": "relu"}, 320, 192),
                ("down1", "down", {"filters": 64, "act": "relu"}, 592, 96),
                ("enc2", "conv", {"filters": 64, "kernel": "3", "act": "relu"}, 864, 96),
                ("down2", "down", {"filters": 128, "act": "relu"}, 1136, 48),
                ("mid_res", "res", {"blocks": 4, "res_scale": 1.0}, 1408, 48),
                ("mid_attn", "attention", {"reduction": "8"}, 1680, 48),
                ("up2", "up", {"filters": 64, "act": "relu"}, 1952, 48),
                ("join2", "concat", {}, 2224, 96),
                ("dec2", "conv", {"filters": 64, "kernel": "3", "act": "relu"}, 2496, 96),
                ("up1", "up", {"filters": 32, "act": "relu"}, 2768, 96),
                ("join1", "concat", {}, 3040, 192),
                ("dec1", "conv", {"filters": 32, "kernel": "3", "act": "relu"}, 3312, 192),
                ("tail", "conv", {"filters": 3, "kernel": "3", "act": "none"}, 3584, 192),
                ("residual", "add", {}, 3856, 288),
                ("out", "output", {}, 4128, 288),
            ],
            [
                ("in", "enc1"),
                ("enc1", "down1"),
                ("down1", "enc2"),
                ("enc2", "down2"),
                ("down2", "mid_res"),
                ("mid_res", "mid_attn"),
                ("mid_attn", "up2"),
                ("enc2", "join2"),
                ("up2", "join2"),
                ("join2", "dec2"),
                ("dec2", "up1"),
                ("enc1", "join1"),
                ("up1", "join1"),
                ("join1", "dec1"),
                ("dec1", "tail"),
                ("tail", "residual"),
                ("in", "residual"),
                ("residual", "out"),
            ],
        ),
    ),
    Template(
        "fast-x2-y",
        "Fast Y-channel ×2",
        "Compact brightness-only ×2 model combining a single RDB branch with a bicubic skip connection.",
        _graph(
            [
                ("in", "input", {"color": "y"}, 48, 192),
                ("head", "conv", {"filters": 32, "kernel": "3", "act": "prelu"}, 320, 96),
                ("rdb1", "rdb", {"channels": 32, "layers": 3}, 592, 96),
                ("expand", "conv", {"filters": 4, "kernel": "3", "act": "none"}, 864, 96),
                ("shuffle", "d2s", {"factor": "2"}, 1136, 96),
                ("bicubic", "upsample", {"factor": "2", "mode": "bicubic"}, 592, 288),
                ("sum", "add", {}, 1408, 192),
                ("out", "output", {}, 1680, 192),
            ],
            [
                ("in", "head"),
                ("head", "rdb1"),
                ("rdb1", "expand"),
                ("expand", "shuffle"),
                ("shuffle", "sum"),
                ("in", "bicubic"),
                ("bicubic", "sum"),
                ("sum", "out"),
            ],
        ),
    ),
)

TEMPLATES_BY_ID: dict[str, Template] = {t.id: t for t in TEMPLATES}

EMPTY: dict[str, Any] = _graph(
    [("in", "input", {"color": "rgb"}, 0, 120), ("out", "output", {}, 400, 120)], []
)
