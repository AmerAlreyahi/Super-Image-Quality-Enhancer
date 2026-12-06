"""Content-addressed /api/v1 input & output paths and shared read-only path-root resolution."""

import uuid
from dataclasses import dataclass
from pathlib import Path

from siqe.core.config import Settings, get_settings
from siqe.core.errors import AppError, NotFoundError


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


def resolve_allowed_dir(raw_path: str, settings: Settings | None = None) -> Path:
    """Resolve a directory inside ``SIQE_PATH_ROOTS`` (either ``root_id/rel`` or an absolute path)."""
    cleaned = raw_path.strip()
    if not cleaned:
        raise AppError(
            "v1.path_not_allowed",
            "Choose a folder path.",
            status=403,
            title="Path not allowed",
            fix="Enter a folder path inside SIQE_PATH_ROOTS.",
        )
    roots = parse_path_roots((settings or get_settings()).path_roots)
    if not roots:
        raise AppError(
            "v1.path_not_allowed",
            "No shared path roots are configured on the server.",
            status=403,
            title="Path not allowed",
            fix="Configure SIQE_PATH_ROOTS on the server or upload a .zip archive instead.",
        )
    candidate = Path(cleaned)
    target: Path | None = None
    if candidate.is_absolute():
        resolved = candidate.resolve()
        for root in roots.values():
            base = root.path.resolve()
            if resolved == base or base in resolved.parents:
                target = resolved
                break
    else:
        rel_norm = cleaned.replace("\\", "/").strip("/")
        if ".." in Path(rel_norm).parts:
            raise AppError(
                "v1.path_not_allowed",
                "Folder path must not escape the configured root directory.",
                status=403,
                title="Path not allowed",
            )
        root_id, _, rel = rel_norm.partition("/")
        matched = roots.get(root_id)
        if matched is not None:
            base = matched.path.resolve()
            resolved = (base / rel).resolve() if rel else base
            if resolved == base or base in resolved.parents:
                target = resolved
    if target is None:
        raise AppError(
            "v1.path_not_allowed",
            f"Folder '{raw_path}' is outside the configured SIQE_PATH_ROOTS.",
            status=403,
            title="Path not allowed",
            fix="Choose a folder inside SIQE_PATH_ROOTS or configure it in .env.",
        )
    if not target.is_dir():
        raise NotFoundError(
            "forge.folder_not_found",
            f"Folder '{raw_path}' does not exist.",
            title="Folder not found",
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
