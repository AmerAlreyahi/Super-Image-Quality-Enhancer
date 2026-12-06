"""Unit tests for /api/v1 storage path roots, output lookup, and job service helpers."""

from pathlib import Path

import pytest

from siqe.core.errors import AppError
from siqe.jobs.service import request_digest
from siqe.storage.v1 import (
    parse_path_roots,
    resolve_shared_path,
    v1_input_path,
    v1_output_dir,
    v1_output_file,
)


def test_parse_path_roots_and_resolve_shared_path(tmp_path: Path) -> None:
    root_dir = tmp_path / "photos"
    sub = root_dir / "2026"
    sub.mkdir(parents=True)
    img = sub / "shot.jpg"
    img.write_bytes(b"img")
    outside = tmp_path / "secret.jpg"
    outside.write_bytes(b"secret")
    (root_dir / "escape.jpg").symlink_to(outside)

    roots = parse_path_roots(f"photos={root_dir}:ro, ignored")
    assert set(roots) == {"photos"}
    assert roots["photos"].read_only is True
    assert resolve_shared_path(roots, "photos", "2026/shot.jpg") == img.resolve()

    for bad_root, bad_rel in (
        ("unknown", "2026/shot.jpg"),
        ("photos", "../secret.jpg"),
        ("photos", "/etc/passwd"),
        ("photos", "escape.jpg"),
        ("photos", ""),
    ):
        with pytest.raises(AppError) as exc:
            resolve_shared_path(roots, bad_root, bad_rel)
        assert exc.value.code == "input.path_outside_root"
        assert exc.value.status == 403

    with pytest.raises(AppError) as missing:
        resolve_shared_path(roots, "photos", "missing.jpg")
    assert missing.value.code == "input.not_found"


def test_v1_input_and_output_paths(tmp_path: Path) -> None:
    inp = v1_input_path(tmp_path, "ab" * 32, ".png")
    assert inp == tmp_path / "v1" / "inputs" / "ab" / "ab" / f"{'ab' * 32}.png"

    out_dir = v1_output_dir(tmp_path, "job-1")
    out_dir.mkdir(parents=True)
    res = out_dir / "result.png"
    res.write_bytes(b"png")
    assert v1_output_file(tmp_path, "job-1", "result.png") == res.resolve()

    with pytest.raises(AppError) as exc:
        v1_output_file(tmp_path, "job-1", "../escape.png")
    assert exc.value.code == "media.not_found"


def test_request_digest_is_order_independent() -> None:
    a = {"task": "upscale", "params": {"restore_faces": True, "scale": 4}}
    b = {"params": {"scale": 4, "restore_faces": True}, "task": "upscale"}
    assert request_digest(a) == request_digest(b)
    assert request_digest(a) != request_digest({"task": "denoise"})
