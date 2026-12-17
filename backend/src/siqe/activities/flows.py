"""Activities for flows: claiming images, running each block, and keeping score.

Every step reads one working file and writes the next under ``tmp/flows/<run>/<item>/``, named
after the step's position in the flow, so a retried step overwrites its own output and never
another's. Outputs are recorded on the item first, which makes those steps safe to retry too.
"""

import asyncio
import shutil
import uuid
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

from sqlalchemy import select, text, update

from siqe.activities.threaded import run_threaded
from siqe.ai.manifest import ModelSpec
from siqe.ai.registry import get_row, get_spec, require_installed
from siqe.assets.records import get_asset, megapixel_limit
from siqe.core.config import get_settings
from siqe.core.errors import AppError
from siqe.core.logging import get_logger
from siqe.db.base import utcnow
from siqe.db.models import (
    Asset,
    FlowRun,
    FlowRunItem,
    ItemState,
    JobState,
)
from siqe.db.session import session_scope
from siqe.flows import ops
from siqe.flows.catalog import NODES_BY_TYPE
from siqe.flows.records import get_run, outputs_root, publish_run, recount, slug
from siqe.imaging.export import ExportOptions, encode
from siqe.imaging.pipeline import resize_to
from siqe.jobs.progress import HeartbeatOnly
from siqe.jobs.records import apply_update
from siqe.library.rules import RuleSet, matches
from siqe.storage.store import get_store

log = get_logger(__name__)


@dataclass
class StepCall:
    run_id: str
    item_id: str
    node_id: str
    node_type: str
    params: dict[str, Any]
    label: str
    src: str | None  # None: the original file
    width: int
    height: int
    key: str  # unique for this position in the flow; names the step's output file
    dry_run: bool = False


@dataclass
class ItemFinish:
    run_id: str
    item_id: str
    state: str
    error: dict[str, Any] | None = None


def _fail(code: str, message: str, fix: str | None = None) -> AppError:
    return AppError(code, message, status=422, fix=fix, retryable=False)


def _item_dir(run_id: str, item_id: str) -> Path:
    return get_settings().data_dir / "tmp" / "flows" / run_id / item_id


async def _asset_for(item_id: str) -> Asset:
    async with session_scope() as session:
        item = await session.get(FlowRunItem, uuid.UUID(item_id))
        if item is None or item.asset_id is None:
            raise _fail("flow.image_missing", "The image was removed from the Library during the run.")
        try:
            asset = await get_asset(session, item.asset_id)
        except AppError as exc:
            raise _fail("flow.image_missing", "The image was removed during the run.") from exc
        session.expunge(asset)
        return asset


def _input(call: StepCall, asset: Asset) -> tuple[Path, int]:
    """The file a step reads, and the megapixel limit that applies to it."""
    if call.src is None:
        path = get_store().original(asset.sha256, asset.extension)
        limit = megapixel_limit(asset) or get_settings().max_input_megapixels
    else:
        path = Path(call.src)
        # Intermediate results were checked on the way in; an upscale may make them larger.
        limit = max(get_settings().max_input_megapixels, call.width * call.height // 1_000_000 + 1)
    if not path.is_file():
        raise _fail("flow.file_missing", "A working file for this image is missing; run the flow again.")
    return path, limit


async def _record(item_id: str, step: dict[str, Any], output: dict[str, Any] | None = None) -> None:
    async with session_scope() as session:
        item = (
            await session.execute(
                select(FlowRunItem).where(FlowRunItem.id == uuid.UUID(item_id)).with_for_update()
            )
        ).scalar_one()
        item.steps = [*(item.steps or []), step]
        if output is not None:
            item.outputs = [*(item.outputs or []), output]


async def _existing_output(item_id: str, node_id: str, key: str) -> dict[str, Any] | None:
    async with session_scope() as session:
        item = await session.get(FlowRunItem, uuid.UUID(item_id))
        for out in (item.outputs if item else None) or []:
            if out.get("node") == node_id and out.get("key") == key:
                return dict(out)
    return None


def _step(call: StepCall, started: float, note: str = "") -> dict[str, Any]:
    loop = asyncio.get_running_loop()
    return {
        "node": call.node_id,
        "key": call.key,
        "label": call.label,
        "ms": round((loop.time() - started) * 1000),
        "note": note,
    }


# ----------------------------------------------------------------------------- run


async def flow_run_start(run_id: str) -> dict[str, Any]:
    async with session_scope() as session:
        run = await get_run(session, uuid.UUID(run_id), for_update=True)
        run.state = JobState.running
        run.started_at = run.started_at or utcnow()
        await recount(session, run)
        if run.job_id:
            await apply_update(session, run.job_id, state=JobState.running, message=f"0 of {run.total}")
        await publish_run(session, run)
        return {"kind": run.kind.value, "dry_run": run.dry_run, "document": _with_queues(run.document)}


def _with_queues(document: dict[str, Any]) -> dict[str, Any]:
    """Mark AI blocks whose model runs on the CPU (ONNX models, including your own) so the
    workflow sends them to the CPU worker instead of the block's usual GPU queue."""
    from siqe.ai.manifest import CPU_ARCHS

    nodes = []
    for node in document.get("nodes", []):
        model_id = (node.get("params") or {}).get("model")
        spec = NODES_BY_TYPE.get(node.get("type", ""))
        if spec is not None and spec.category == "ai" and isinstance(model_id, str):
            try:
                if get_spec(model_id).arch in CPU_ARCHS:
                    node = {**node, "queue": "cpu"}
            except AppError:
                pass  # an unknown model fails in its step, with the step's error
        nodes.append(node)
    return {**document, "nodes": nodes}


async def flow_next_items(run_id: str, limit: int) -> list[str]:
    """Claim up to ``limit`` waiting images, in order. Claimed images are never handed out twice."""
    async with session_scope() as session:
        run_uuid = uuid.UUID(run_id)
        bind = session.get_bind()
        if bind is not None and bind.dialect.name == "postgresql":
            rows = await session.execute(
                text(
                    """
                    UPDATE flow_run_items SET state = 'running', started_at = now()
                    WHERE id IN (
                        SELECT id FROM flow_run_items
                        WHERE run_id = :run AND state = 'pending'
                        ORDER BY position
                        LIMIT :limit
                        FOR UPDATE SKIP LOCKED
                    )
                    RETURNING id, position
                    """
                ),
                {"run": run_uuid, "limit": limit},
            )
            return [str(r.id) for r in sorted(rows, key=lambda r: r.position)]

        selected = list(
            (
                await session.execute(
                    select(FlowRunItem)
                    .where(FlowRunItem.run_id == run_uuid, FlowRunItem.state == ItemState.pending)
                    .order_by(FlowRunItem.position.asc())
                    .limit(limit)
                )
            ).scalars()
        )
        now = utcnow()
        for item in selected:
            item.state = ItemState.running
            item.started_at = now
        await session.flush()
        return [str(item.id) for item in selected]


async def flow_run_finish(run_id: str, cancelled: bool) -> dict[str, Any]:
    async with session_scope() as session:
        run = await get_run(session, uuid.UUID(run_id), for_update=True)
        await session.execute(
            update(FlowRunItem)
            .where(
                FlowRunItem.run_id == run.id, FlowRunItem.state.in_([ItemState.pending, ItemState.running])
            )
            .values(state=ItemState.skipped, finished_at=utcnow(), error={"message": "The run was stopped"})
        )
        await recount(session, run)
        run.state = (
            JobState.cancelled
            if cancelled
            else JobState.failed
            if run.total and run.failed == run.total
            else JobState.succeeded
        )
        run.finished_at = utcnow()
        parts = [f"{run.done} done"]
        if run.failed:
            parts.append(f"{run.failed} failed")
        if run.skipped:
            parts.append(f"{run.skipped} skipped")
        message = ", ".join(parts)
        summary = {"run_id": run_id, "done": run.done, "failed": run.failed, "skipped": run.skipped}
        if run.job_id:
            await apply_update(
                session,
                run.job_id,
                state=run.state,
                progress=1.0,
                message=message,
                result=summary,
                error={"code": "flow.all_failed", "message": message}
                if run.state == JobState.failed
                else None,
            )
        await publish_run(session, run)
    await asyncio.to_thread(shutil.rmtree, get_settings().data_dir / "tmp" / "flows" / run_id, True)
    return summary


# ---------------------------------------------------------------------------- item


async def flow_item_start(run_id: str, item_id: str) -> dict[str, Any]:
    asset = await _asset_for(item_id)
    if asset.status.value != "ready":
        raise _fail("asset.not_ready", f"{asset.original_name} isn't ready (it is {asset.status.value}).")
    async with session_scope() as session:
        item = await session.get(FlowRunItem, uuid.UUID(item_id))
        if item is not None:
            item.state = ItemState.running
            item.started_at = item.started_at or utcnow()
            item.name = asset.original_name
            item.steps, item.outputs, item.error = [], [], None  # a retried item starts clean
    return {
        "asset_id": str(asset.id),
        "name": asset.original_name,
        "width": asset.width,
        "height": asset.height,
    }


async def flow_item_finish(finish: ItemFinish) -> None:
    async with session_scope() as session:
        item = await session.get(FlowRunItem, uuid.UUID(finish.item_id))
        if item is None:
            return
        item.state = ItemState(finish.state)
        item.finished_at = utcnow()
        item.error = finish.error
        run = await get_run(session, uuid.UUID(finish.run_id), for_update=True)
        await recount(session, run)
        if run.job_id:
            finished = run.done + run.failed + run.skipped
            await apply_update(
                session,
                run.job_id,
                progress=finished / max(1, run.total),
                message=f"{finished} of {run.total}" + (f" · {run.failed} failed" if run.failed else ""),
            )
        await publish_run(session, run)
    await asyncio.to_thread(shutil.rmtree, _item_dir(finish.run_id, finish.item_id), True)


# ------------------------------------------------------------------------- decide


def _facts(asset: Asset, width: int, height: int) -> dict[str, Any]:
    folder = (asset.source or {}).get("path") if (asset.source or {}).get("kind") == "folder" else None
    return {
        "width": width,
        "height": height,
        "format": asset.format,
        "color": None,
        "tags": [],
        "sharpness": None,
        "has_gps": asset.has_gps,
        "ai_result": asset.parent_id is not None,
        "duplicate": False,
        "taken_at": None,
        "created_at": asset.created_at,
        "name": asset.original_name,
        "folder": folder,
        "faces": None,
    }


async def flow_condition(call: StepCall) -> dict[str, Any]:
    started = asyncio.get_running_loop().time()
    asset = await _asset_for(call.item_id)
    yes = matches(RuleSet.model_validate(call.params["rules"]), _facts(asset, call.width, call.height))
    port = "yes" if yes else "no"
    await _record(call.item_id, _step(call, started, port))
    return {"port": port, "note": ""}


# ------------------------------------------------------------------- edit and AI


async def flow_edit(call: StepCall) -> dict[str, Any]:
    started = asyncio.get_running_loop().time()
    asset = await _asset_for(call.item_id)
    src, limit = _input(call, asset)
    out = _item_dir(call.run_id, call.item_id) / f"{call.key}.png"
    try:
        width, height = await asyncio.to_thread(
            ops.run_step, call.node_type, call.params, src, out, max_megapixels=limit
        )
    except AppError as exc:
        raise _fail(exc.code, exc.detail, exc.fix) from exc
    await _record(call.item_id, _step(call, started, f"{width} × {height}"))
    return {"path": str(out), "width": width, "height": height}


TASK_FOR_NODE = {
    "upscale": "upscale",
    "denoise": "denoise",
    "deblur": "deblur",
    "colorize": "colorize",
    "remove_background": "background",
    "restore_faces": "face",
    "erase": "erase",
    "onnx": "onnx",
}


def _rect_mask_dict(params: dict[str, Any], width: int, height: int) -> dict[str, Any]:
    """Build a valid brush-stroke Mask dictionary covering the configured percentage box."""
    x0 = max(0.0, min(0.99, float(params.get("x", 0)) / 100.0))
    y0 = max(0.0, min(0.99, float(params.get("y", 0)) / 100.0))
    rw = max(0.01, min(1.0 - x0, float(params.get("width", 20)) / 100.0))
    rh = max(0.01, min(1.0 - y0, float(params.get("height", 20)) / 100.0))

    aspect = max(1, width) / max(1, height)
    r = max(0.005, min(0.05, rw / 2.5, (rh / max(0.1, aspect)) / 2.5, 0.5))
    ry = r * aspect
    inset_x = min(rw * 0.45, r)
    inset_y = min(rh * 0.45, ry)
    start_x = x0 + inset_x
    end_x = max(start_x, x0 + rw - inset_x)
    start_y = y0 + inset_y
    end_y = max(start_y, y0 + rh - inset_y)

    step_y = max(ry * 1.1, (end_y - start_y) / 390.0, 0.002)
    strokes: list[dict[str, Any]] = []
    y = start_y
    while y <= end_y + 1e-6 and len(strokes) < 400:
        strokes.append(
            {"points": [(round(start_x, 5), round(y, 5)), (round(end_x, 5), round(y, 5))], "radius": r}
        )
        y += step_y
    if not strokes:
        mid_y = round((start_y + end_y) / 2.0, 5)
        strokes.append({"points": [(round(start_x, 5), mid_y), (round(end_x, 5), mid_y)], "radius": r})
    return {"strokes": strokes}


async def _model(call: StepCall) -> tuple[ModelSpec, dict[str, Any]]:
    try:
        spec = get_spec(call.params["model"])
    except AppError as exc:
        raise _fail(exc.code, exc.detail, exc.fix) from exc
    if call.node_type == "onnx":
        if spec.arch != "onnx":
            raise _fail(
                "flow.wrong_model",
                f"{spec.name} is not an ONNX tiled model.",
                "Pick a user ONNX model or Forge ONNX export.",
            )
    elif spec.task != TASK_FOR_NODE[call.node_type]:
        raise _fail("flow.wrong_model", f"{spec.name} can't be used for {call.label}.", "Pick another model.")
    async with session_scope() as session:
        try:
            await require_installed(session, spec)
        except AppError as exc:
            raise _fail(exc.code, exc.detail, exc.fix) from exc
        row = await get_row(session, spec.id)
        return spec, dict(row.calibration or {}) if row else {}


async def _ai(call: StepCall) -> dict[str, Any]:
    from siqe.activities.ai import run_cpu_file, run_model_file
    from siqe.ai.manifest import CPU_ARCHS

    started = asyncio.get_running_loop().time()
    spec, calibrations = await _model(call)
    asset = await _asset_for(call.item_id)
    src, limit = _input(call, asset)
    folder = _item_dir(call.run_id, call.item_id)
    folder.mkdir(parents=True, exist_ok=True)
    out = folder / f"{call.key}.png"
    mask = _rect_mask_dict(call.params, call.width, call.height) if call.node_type == "erase" else None
    if spec.arch in CPU_ARCHS:
        result = await run_cpu_file(spec, src, out, reporter=HeartbeatOnly(), limit=limit, mask=mask)
    else:
        result = await run_model_file(
            spec,
            src,
            out,
            folder / f"{call.key}.canvas",
            device_request="auto",
            restore_faces=bool(call.params.get("restore_faces")),
            reporter=HeartbeatOnly(),
            limit=limit,
            size=(call.width, call.height),
            calibrations=calibrations,
        )
    where = result.get("device_name") or "CPU"
    note = f"{result['width']} × {result['height']} · {spec.name} on {where}"
    if result.get("fallbacks"):
        note += f" (adjusted: {result['fallbacks'][-1]})"
    await _record(call.item_id, _step(call, started, note))
    return {"path": str(out), "width": result["width"], "height": result["height"]}


async def flow_ai_gpu(call: StepCall) -> dict[str, Any]:
    return await _ai(call)


async def flow_ai_cpu(call: StepCall) -> dict[str, Any]:
    return await _ai(call)


# ------------------------------------------------------------------------ outputs


def _file_name(pattern: str, *, original: str, flow: str, n: int, when: datetime) -> str:
    stem = Path(original).stem or "image"
    name = (
        (pattern or "{name}")
        .replace("{name}", stem)
        .replace("{flow}", slug(flow))
        .replace("{n}", str(n))
        .replace("{date}", when.strftime("%Y-%m-%d"))
    )
    cleaned = "".join(c for c in name if c not in '<>:"/\\|?*\0').strip(" .")
    return cleaned[:150] or stem


def _unique(path: Path) -> Path:
    if not path.exists():
        return path
    for n in range(2, 10_000):
        candidate = path.with_name(f"{path.stem}-{n}{path.suffix}")
        if not candidate.exists():
            return candidate
    raise _fail("flow.too_many_files", "Too many files with the same name in the output folder.")


async def _export(call: StepCall, asset: Asset, run: FlowRun, position: int) -> dict[str, Any]:
    p = call.params
    options = ExportOptions.model_validate(
        {
            "format": p["format"],
            "quality": p["quality"],
            "max_side": p.get("max_side"),
            "target_kb": p.get("target_kb"),
            "strip_metadata": p["strip_metadata"],
        }
    )
    src, limit = _input(call, asset)
    root = outputs_root()
    run_dir = (root / run.output_dir).resolve()
    folder = (run_dir / (p.get("folder") or "").strip("/\\")).resolve()
    if run_dir not in folder.parents and folder != run_dir:
        raise _fail("flow.bad_folder", "The export subfolder must stay inside the run folder.")
    from siqe.imaging.formats import OUTPUT_FORMATS

    name = _file_name(
        p.get("name") or "{name}",
        original=asset.original_name,
        flow=run.flow_name,
        n=position,
        when=run.created_at,
    )
    target = _unique(folder / f"{name}{OUTPUT_FORMATS[options.format].extension}")
    tmp = get_settings().data_dir / "tmp"

    def work(state: Any) -> Any:
        folder.mkdir(parents=True, exist_ok=True)
        image = resize_to(ops.load(src, limit), options.max_side)
        return encode(image, options, target, tmp, progress=lambda f: state.update(f, "Encoding"))

    try:
        result = await run_threaded(work, HeartbeatOnly())  # type: ignore[arg-type]
    except AppError as exc:
        raise _fail(exc.code, exc.detail, exc.fix) from exc
    return {
        "kind": "export",
        "path": str(target.relative_to(root)),
        "width": result.width,
        "height": result.height,
        "size_bytes": result.size_bytes,
        "format": options.format,
    }


async def flow_output(call: StepCall) -> dict[str, Any]:
    started = asyncio.get_running_loop().time()
    previous = await _existing_output(call.item_id, call.node_id, call.key)
    if previous is not None:  # a retry after the output was already made
        return {"output": previous}
    asset = await _asset_for(call.item_id)
    async with session_scope() as session:
        run = await get_run(session, uuid.UUID(call.run_id))
        session.expunge(run)
        item = await session.get(FlowRunItem, uuid.UUID(call.item_id))
        position = (item.position + 1) if item else 1
    if call.node_type not in NODES_BY_TYPE or call.node_type != "export":
        raise _fail("flow.unknown_step", f"No output called {call.node_type}.")
    output = await _export(call, asset, run, position)
    note = f"{output['path']} · {output['size_bytes'] / 1024:,.0f} KB"
    output = {"node": call.node_id, "key": call.key, **output}
    await _record(call.item_id, _step(call, started, note), output)
    return {"output": output}
