import uuid
import zipfile
from pathlib import Path

import numpy as np
import pytest
import pyvips

from siqe.core.config import Settings
from siqe.core.errors import AppError, NotFoundError
from siqe.forge import datasets
from siqe.storage.v1 import resolve_allowed_dir


def _write_png(path: Path, width: int = 320, height: int = 320) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(7)
    arr = rng.integers(0, 255, size=(height, width, 3), dtype=np.uint8)
    img = pyvips.Image.new_from_memory(arr, width, height, 3, "uchar")
    img.pngsave(str(path))


def test_resolve_allowed_dir_accepts_root_id_and_absolute(tmp_path: Path) -> None:
    photos = tmp_path / "photos"
    sub = photos / "batch1"
    sub.mkdir(parents=True)
    settings = Settings(path_roots=f"photos={photos}:ro")

    assert resolve_allowed_dir("photos/batch1", settings) == sub.resolve()
    assert resolve_allowed_dir("photos", settings) == photos.resolve()
    assert resolve_allowed_dir(str(sub), settings) == sub.resolve()


def test_resolve_allowed_dir_rejects_traversal_and_missing(tmp_path: Path) -> None:
    photos = tmp_path / "photos"
    outside = tmp_path / "outside"
    photos.mkdir()
    outside.mkdir()
    settings = Settings(path_roots=f"photos={photos}:ro")

    with pytest.raises(AppError) as exc:
        resolve_allowed_dir("../outside", settings)
    assert exc.value.code == "v1.path_not_allowed"

    with pytest.raises(AppError) as exc2:
        resolve_allowed_dir(str(outside), settings)
    assert exc2.value.code == "v1.path_not_allowed"

    with pytest.raises(AppError) as exc3:
        resolve_allowed_dir("photos/batch", Settings(path_roots=""))
    assert exc3.value.code == "v1.path_not_allowed"

    with pytest.raises(NotFoundError) as exc4:
        resolve_allowed_dir("photos/missing", settings)
    assert exc4.value.code == "forge.folder_not_found"


def test_collect_folder_images_and_build_crops(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    folder = tmp_path / "src"
    _write_png(folder / "b.png")
    _write_png(folder / "nested" / "a.png")
    (folder / "notes.txt").write_text("ignore me")

    images = datasets.collect_folder_images(folder, limit=10)
    assert [p.name for _, p in images] == ["b.png", "a.png"]

    data_dir = tmp_path / "data"
    monkeypatch.setenv("SIQE_DATA_DIR", str(data_dir))
    from siqe.core.config import get_settings

    get_settings.cache_clear()
    try:
        ds_id = uuid.uuid4()
        settings = datasets.DatasetSettings(crop=128, crops_per_image=2, min_width=128, min_height=128)
        built = datasets.build(ds_id, images, settings)
        assert built.images == 2
        assert built.train > 0
    finally:
        get_settings.cache_clear()


def test_extract_zip_images_valid_and_rejects_zip_slip(tmp_path: Path) -> None:
    img_path = tmp_path / "sample.png"
    _write_png(img_path, 256, 256)

    good_zip = tmp_path / "good.zip"
    with zipfile.ZipFile(good_zip, "w") as zf:
        zf.write(img_path, "folder/sample.png")
        zf.writestr("folder/readme.txt", "ignored")
        zf.writestr("__MACOSX/._sample.png", "ignored")

    count, _ = datasets.inspect_zip(good_zip)
    assert count == 1

    dest = tmp_path / "out"
    extracted = datasets.extract_zip_images(good_zip, dest, limit=10)
    assert len(extracted) == 1
    assert extracted[0][1].is_file()

    evil_zip = tmp_path / "evil.zip"
    with zipfile.ZipFile(evil_zip, "w") as zf:
        zf.write(img_path, "../escape.png")

    with pytest.raises(AppError) as exc:
        datasets.extract_zip_images(evil_zip, dest, limit=10)
    assert exc.value.code == "forge.bad_zip"
