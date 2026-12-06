"""Content-addressed /api/v1 input & output paths and shared read-only path-root resolution."""

import uuid
from dataclasses import dataclass
from pathlib import Path

from siqe.core.errors import AppError


@dataclass(frozen=True)
class PathRoot:
    id: str
    path: Path
    label: str
    read_only: bool = True


def parse_path_roots(raw: str) -> dict[str, PathRoot]:
    """Parse ``SIQE_PATH_ROOTS`` (e.g. ``photos=/mnt/nas/photos:ro,work=/data/in``)."""
    roots: dict[str, PathRoot] = {}
    for entry in (part.strip() for part in raw.split(",")):
        if not entry or "=" not in entry:
            continue
        root_id, rest = entry.split("=", 1)
        root_id = root_id.strip()
        if not root_id:
            continue
        read_only = True
        path_str = rest.strip()
        if path_str.endswith(":ro"):
            path_str = path_str[:-3]
            read_only = True
        elif path_str.endswith(":rw"):
            path_str = path_str[:-3]
            read_only = False
        roots[root_id] = PathRoot(id=root_id, path=Path(path_str), label=root_id, read_only=read_only)
    return roots


def resolve_shared_path(roots: dict[str, PathRoot], root_id: str, rel: str) -> Path:
    """Resolve ``rel`` inside ``roots[root_id]``, refusing traversal or symlink escapes."""
    root = roots.get(root_id)
    if root is None:
        raise AppError(
            "input.path_outside_root",
            f"Unknown shared path root '{root_id}'.",
            status=403,
            title="Path not allowed",
            fix="Configure SIQE_PATH_ROOTS on the server or upload the file instead.",
        )
    rel_path = Path(rel)
    if rel_path.is_absolute() or ".." in rel_path.parts or not rel.strip():
        raise AppError(
            "input.path_outside_root",
            "Shared path must be relative to the configured root.",
            status=403,
            title="Path not allowed",
        )
    base = root.path.resolve()
    target = (base / rel_path).resolve()
    if base not in target.parents:
        raise AppError(
            "input.path_outside_root",
            "Shared path escapes the configured root directory.",
            status=403,
            title="Path not allowed",
        )
    if not target.is_file():
        raise AppError(
            "input.not_found",
            f"File '{rel}' does not exist in root '{root_id}'.",
            status=404,
            title="Input not found",
        )
    return target


def v1_input_path(data_dir: Path, sha256: str, extension: str) -> Path:
    return data_dir / "v1" / "inputs" / sha256[:2] / sha256[2:4] / f"{sha256}{extension}"


def v1_output_dir(data_dir: Path, job_id: uuid.UUID | str) -> Path:
    return data_dir / "v1" / "outputs" / str(job_id)


def v1_output_file(data_dir: Path, job_id: uuid.UUID | str, name: str) -> Path:
    base = v1_output_dir(data_dir, job_id).resolve()
    target = (base / name).resolve()
    if base not in target.parents or not target.is_file():
        raise AppError("media.not_found", f"Output '{name}' not found.", status=404, title="Not found")
    return target
