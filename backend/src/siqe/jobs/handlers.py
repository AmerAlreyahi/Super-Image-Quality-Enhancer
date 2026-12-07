"""Resumable JobScheduler handlers replacing Temporal workflows for Option D."""

import asyncio
import uuid
from typing import Any

from siqe.activities.ai import (
    TORCH_ARCHS,
    AiRunRequest,
    V1AiRunRequest,
    discard_run_files,
    discard_v1_outputs,
    register_result,
    run_background,
)
from siqe.activities.assets import AssetFailure, mark_asset_failed, prepare_asset
from siqe.activities.flows import (
    ItemFinish,
    StepCall,
    flow_ai_cpu,
    flow_condition,
    flow_edit,
    flow_item_finish,
    flow_item_start,
    flow_next_items,
    flow_output,
    flow_run_finish,
    flow_run_start,
)
from siqe.activities.forge import (
    forge_build_dataset,
    forge_dataset_failed,
    forge_run_finish,
    forge_run_start,
)
from siqe.activities.models import (
    ModelFailure,
    OnnxImport,
    discard_onnx_upload,
    import_onnx,
    install_model,
    mark_model_failed,
)
from siqe.activities.selftest import cpu_probe
from siqe.ai.manifest import MODELS_BY_ID
from siqe.core.config import get_settings
from siqe.core.errors import AppError
from siqe.core.logging import get_logger
from siqe.db.models import ForgeRun, JobState
from siqe.db.session import session_scope
from siqe.flows.catalog import NODES_BY_TYPE
from siqe.flows.document import input_node, node_by_id, steps_after
from siqe.jobs.scheduler import JobCancelledError, JobContext, JobScheduler, JobYielded
from siqe.workers.gpu_proc import GpuWorkerClient

log = get_logger(__name__)

JOB_KINDS: tuple[str, ...] = (
    "system.self_test",
    "asset.ingest",
    "model.install",
    "model.import",
    "ai.run",
    "v1.ai",
    "flow.run",
    "forge.dataset",
    "forge.train",
    "forge.publish",
    "forge.export",
)

_UNEXPECTED = "job.unexpected"
_UNEXPECTED_MSG = "Something unexpected went wrong. Check the SIQE server logs for details."


def _extract_failure(exc: BaseException) -> tuple[str, str, str | None]:
    if isinstance(exc, AppError):
        return exc.code, exc.detail, exc.fix
    code = getattr(exc, "type", None)
    if isinstance(code, str) and "." in code:
        details = getattr(exc, "details", None)
        fix = (
            str(details[0]["fix"])
            if isinstance(details, tuple | list)
            and details
            and isinstance(details[0], dict)
            and details[0].get("fix")
            else None
        )
        return code, str(exc), fix
    log.exception("job.unexpected_failure", error=str(exc))
    return _UNEXPECTED, _UNEXPECTED_MSG, None


async def _set_job_message(ctx: JobContext, message: str, *, progress: float | None = None) -> None:
    await ctx.report(progress if progress is not None else 0.0, message, force=True)


async def handle_self_test(ctx: JobContext, gpu: GpuWorkerClient) -> dict[str, Any]:
    job_id = str(ctx.job_id)
    await ctx.report(0.1, "Checking CPU capabilities", force=True)
    cpu = await cpu_probe(job_id)
    ctx.raise_if_cancelled()
    await ctx.report(0.5, "Checking GPU worker", force=True)
    gpu_info = await gpu.run("gpu_probe", [job_id], ctx=ctx)
    summary = gpu_info.get("device_name") or ("CPU only" if gpu_info.get("device") == "cpu" else "No PyTorch")
    await ctx.report(1.0, f"All checks passed · {summary}", force=True)
    return {"cpu": cpu, "gpu": gpu_info}


async def handle_asset_ingest(ctx: JobContext) -> dict[str, Any]:
    job_id = str(ctx.job_id)
    asset_id = str(ctx.params["asset_id"])
    await _set_job_message(ctx, "Preparing previews")
    try:
        sizes = await prepare_asset(job_id, asset_id)
    except (JobCancelledError, asyncio.CancelledError):
        raise
    except Exception as exc:
        code, message, _fix = _extract_failure(exc)
        await mark_asset_failed(AssetFailure(asset_id, code, message))
        raise AppError(code, message, status=500, retryable=False) from exc
    await _set_job_message(ctx, "Ready", progress=1.0)
    return sizes


async def handle_model_install(ctx: JobContext) -> dict[str, Any]:
    job_id = str(ctx.job_id)
    model_id = str(ctx.params["model_id"])
    await _set_job_message(ctx, "Downloading")
    try:
        result = await install_model(job_id, model_id)
    except (JobCancelledError, asyncio.CancelledError):
        await mark_model_failed(ModelFailure(model_id, "cancelled", "Cancelled"))
        raise
    except Exception as exc:
        code, message, fix = _extract_failure(exc)
        await mark_model_failed(ModelFailure(model_id, code, message))
        raise AppError(code, message, status=500, fix=fix, retryable=False) from exc
    size_mb = result["size_bytes"] / 1e6
    await _set_job_message(ctx, f"Installed ({size_mb:,.0f} MB)", progress=1.0)
    return result


async def handle_model_import(ctx: JobContext) -> dict[str, Any]:
    req_data = ctx.params.get("request") or {
        "job_id": str(ctx.job_id),
        "staged": str(ctx.params["staged"]),
        "model_id": str(ctx.params["model_id"]),
        "name": str(ctx.params["name"]),
        "task": ctx.params.get("task"),
        "sha256": str(ctx.params["sha256"]),
        "size": int(ctx.params["size_bytes"]),
    }
    req = OnnxImport(**req_data)
    await _set_job_message(ctx, "Checking the model")
    try:
        result = await import_onnx(req)
    except (JobCancelledError, asyncio.CancelledError):
        await discard_onnx_upload(req)
        raise
    except Exception as exc:
        await discard_onnx_upload(req)
        code, message, fix = _extract_failure(exc)
        raise AppError(code, message, status=422, fix=fix, retryable=False) from exc
    label = f"×{result['scale']} upscaler" if result["scale"] > 1 else result["task"]
    await _set_job_message(ctx, f"Added {result['name']} ({label})", progress=1.0)
    return result


async def handle_ai_run(ctx: JobContext, gpu: GpuWorkerClient) -> dict[str, Any]:
    job_id = str(ctx.job_id)
    req = AiRunRequest(
        asset_id=str(ctx.params["asset_id"]),
        model_id=str(ctx.params["model_id"]),
        device=str(ctx.params.get("device", "auto")),
        restore_faces=bool(ctx.params.get("restore_faces", False)),
        mask=ctx.params.get("mask"),
        on_cpu=bool(ctx.params.get("on_cpu", False)),
    )
    spec = MODELS_BY_ID.get(req.model_id)
    if get_settings().fake_models:
        from siqe.ai.fake import fake_v1_run

        await _set_job_message(ctx, "Running fake fixture model")
        result = await fake_v1_run(job_id, req, spec=spec)
        prov = result["provenance"]
        out0 = result["outputs"][0]
        msg = f"{out0['width']:,} × {out0['height']:,} in {prov['seconds']:.1f} s on {prov['device']}"
        await _set_job_message(ctx, msg, progress=1.0)
        return result

    on_gpu = not req.on_cpu and (spec is None or spec.arch in TORCH_ARCHS)
    await _set_job_message(ctx, "Running model")
    try:
        if on_gpu:
            result = await gpu.run("run_model", [job_id, req], ctx=ctx)
        else:
            result = await run_background(job_id, req)
        ctx.raise_if_cancelled()
        asset_id = await register_result(job_id, req, result)
        await _set_job_message(ctx, "Preparing previews", progress=0.9)
        await prepare_asset(job_id, asset_id, 0.9, 0.1)
    except (JobCancelledError, asyncio.CancelledError):
        await discard_run_files(job_id)
        raise
    except Exception as exc:
        await discard_run_files(job_id)
        code, message, fix = _extract_failure(exc)
        raise AppError(code, message, status=500, fix=fix, retryable=False) from exc

    summary = {k: v for k, v in result.items() if k != "path"} | {"asset_id": asset_id}
    where = result["device_name"]
    msg = f"{result['width']:,} × {result['height']:,} in {result['seconds']:.0f} s on {where}"
    if result.get("fallbacks"):
        msg += f" (adjusted: {result['fallbacks'][-1]})"
    if result.get("nonfinite"):
        msg += f"; the model produced {result['nonfinite']:,} invalid values, which were replaced"
    await _set_job_message(ctx, msg, progress=1.0)
    return summary


async def handle_v1_ai(ctx: JobContext, gpu: GpuWorkerClient) -> dict[str, Any]:
    job_id = str(ctx.job_id)
    raw_req = dict(ctx.params.get("request") or {})
    req = V1AiRunRequest(**raw_req)
    spec = MODELS_BY_ID.get(req.model_id)
    if get_settings().fake_models:
        from siqe.ai.fake import fake_v1_run

        await _set_job_message(ctx, "Running fake fixture model")
        result = await fake_v1_run(job_id, req, spec=spec)
        prov = result["provenance"]
        out0 = result["outputs"][0]
        msg = f"{out0['width']:,} × {out0['height']:,} in {prov['seconds']:.1f} s on {prov['device']}"
        await _set_job_message(ctx, msg, progress=1.0)
        return result

    on_gpu = not req.on_cpu and (spec is None or spec.arch in TORCH_ARCHS)
    await _set_job_message(ctx, "Running model")
    try:
        if on_gpu:
            result = await gpu.run("run_v1_model", [job_id, req], ctx=ctx)
        else:
            from siqe.activities.ai import run_v1_background

            result = await run_v1_background(job_id, req)
    except (JobCancelledError, asyncio.CancelledError):
        await discard_v1_outputs(job_id)
        raise
    except Exception as exc:
        await discard_v1_outputs(job_id)
        code, message, fix = _extract_failure(exc)
        raise AppError(code, message, status=500, fix=fix, retryable=False) from exc

    prov = result["provenance"]
    out0 = result["outputs"][0]
    msg = f"{out0['width']:,} × {out0['height']:,} in {prov['seconds']:.0f} s on {prov['device']}"
    await _set_job_message(ctx, msg, progress=1.0)
    return result


async def _run_flow_item(
    ctx: JobContext,
    gpu: GpuWorkerClient,
    run_id: str,
    item_id: str,
    document: dict[str, Any],
    dry_run: bool,
) -> str:
    state, error = "done", None
    outputs = 0

    async def step(node: dict[str, Any], src: str | None, size: tuple[int, int], key: str) -> None:
        nonlocal outputs
        ctx.raise_if_cancelled()
        spec = NODES_BY_TYPE[node["type"]]
        call = StepCall(
            run_id=run_id,
            item_id=item_id,
            node_id=node["id"],
            node_type=node["type"],
            params=node.get("params", {}),
            label=node.get("label") or spec.label,
            src=src,
            width=size[0],
            height=size[1],
            key=key,
            dry_run=dry_run,
        )
        port: str | None = "out"
        if spec.category == "condition":
            decision = await flow_condition(call)
            port = decision["port"]
        elif spec.transforms:
            if spec.category == "ai":
                on_gpu = node.get("queue", spec.queue) == "gpu"
                res = await gpu.run("flow_ai_gpu", [call], ctx=ctx) if on_gpu else await flow_ai_cpu(call)
            else:
                res = await flow_edit(call)
            src, size = res["path"], (res["width"], res["height"])
        else:
            await flow_output(call)
            outputs += 1
        if port is None:
            return
        for idx, target in enumerate(steps_after(document, node["id"], port)):
            await step(node_by_id(document, target), src, size, f"{key}.{idx}")

    try:
        info = await flow_item_start(run_id, item_id)
        start = input_node(document)
        for idx, target in enumerate(steps_after(document, start)):
            await step(node_by_id(document, target), None, (info["width"], info["height"]), f"s{idx}")
        if outputs == 0:
            state = "skipped"
    except (JobCancelledError, asyncio.CancelledError):
        raise
    except Exception as exc:
        code, message, fix = _extract_failure(exc)
        state, error = "failed", {"code": code, "message": message, "fix": fix}
    await flow_item_finish(ItemFinish(run_id, item_id, state, error))
    return state


async def handle_flow_run(ctx: JobContext, gpu: GpuWorkerClient) -> dict[str, Any]:
    run_id = str(ctx.params["run_id"])
    concurrency = max(1, min(32, int(ctx.params.get("concurrency") or get_settings().flow_concurrency)))
    info = await flow_run_start(run_id)
    dry_run, document = bool(info["dry_run"]), info["document"]
    sem = asyncio.Semaphore(concurrency)

    async def _bounded_item(item_id: str) -> str:
        async with sem:
            return await _run_flow_item(ctx, gpu, run_id, item_id, document, dry_run)

    try:
        while True:
            ctx.raise_if_cancelled()
            items = await flow_next_items(run_id, concurrency)
            if not items:
                break
            await asyncio.gather(*(_bounded_item(item_id) for item_id in items), return_exceptions=True)
    except (JobCancelledError, asyncio.CancelledError):
        await flow_run_finish(run_id, True)
        raise
    return await flow_run_finish(run_id, False)


async def handle_forge_dataset(ctx: JobContext) -> dict[str, Any]:
    dataset_id = str(ctx.params["dataset_id"])
    await _set_job_message(ctx, "Choosing images")
    try:
        result = await forge_build_dataset(dataset_id)
    except (JobCancelledError, asyncio.CancelledError):
        await forge_dataset_failed(dataset_id, {"code": "job.cancelled", "message": "Cancelled"})
        raise
    except Exception as exc:
        code, message, fix = _extract_failure(exc)
        await forge_dataset_failed(dataset_id, {"code": code, "message": message})
        raise AppError(code, message, status=500, fix=fix, retryable=False) from exc
    crops = result["train"] + result["val"]
    msg = f"{crops:,} crops from {result['images']:,} images"
    if result["skipped"]:
        msg += f"; {result['skipped']:,} skipped"
    await _set_job_message(ctx, msg, progress=1.0)
    return result


async def _forge_run_flags(run_id: str) -> tuple[bool, bool]:
    async with session_scope() as session:
        run = await session.get(ForgeRun, uuid.UUID(run_id))
        if run is None:
            return False, True
        return bool(run.paused), bool(run.state == JobState.cancelled)


async def handle_forge_train(
    ctx: JobContext, gpu: GpuWorkerClient, scheduler: JobScheduler
) -> dict[str, Any]:
    run_id = str(ctx.params["run_id"])
    await forge_run_start(run_id)
    try:
        while True:
            ctx.raise_if_cancelled()
            paused, stopped = await _forge_run_flags(run_id)
            if stopped:
                return await forge_run_finish(run_id, "succeeded")
            if paused:
                await asyncio.sleep(0.5)
                continue
            if await scheduler.has_waiting_interactive("gpu"):
                raise JobYielded("Yielding GPU to interactive request.")
            res = await gpu.run("forge_train_chunk", [run_id], ctx=ctx)
            if res.get("done"):
                return await forge_run_finish(run_id, "succeeded")
            if res.get("yielded") or await scheduler.has_waiting_interactive("gpu"):
                raise JobYielded("Yielding GPU to interactive request.")
    except (JobYielded, JobCancelledError, asyncio.CancelledError) as exc:
        if isinstance(exc, JobYielded):
            raise
        await forge_run_finish(run_id, "cancelled")
        raise
    except Exception as exc:
        code, message, fix = _extract_failure(exc)
        await forge_run_finish(run_id, "failed", {"code": code, "message": message})
        raise AppError(code, message, status=500, fix=fix, retryable=False) from exc


async def handle_forge_publish(ctx: JobContext, gpu: GpuWorkerClient) -> dict[str, Any]:
    run_id = str(ctx.params["run_id"])
    name = str(ctx.params["name"])
    summary = str(ctx.params.get("summary", ""))
    await _set_job_message(ctx, "Scoring on held-out photos")
    result = await gpu.run("forge_publish", [run_id, name, summary], ctx=ctx)
    msg = (
        f"Added {result['name']} to AI Lab: {result['psnr']:.2f} dB (bicubic {result['bicubic_psnr']:.2f} dB)"
    )
    await _set_job_message(ctx, msg, progress=1.0)
    return dict(result)


async def handle_forge_export(ctx: JobContext, gpu: GpuWorkerClient) -> dict[str, Any]:
    job_id = str(ctx.job_id)
    run_id = str(ctx.params["run_id"])
    await _set_job_message(ctx, "Exporting to ONNX")
    result = await gpu.run("forge_export_onnx", [job_id, run_id], ctx=ctx)
    size_mb = result["size"] / 1e6
    msg = f"Exported step {result['step']} ({size_mb:,.1f} MB), matches PyTorch"
    await _set_job_message(ctx, msg, progress=1.0)
    return dict(result)


def register_all_handlers(scheduler: JobScheduler, gpu: GpuWorkerClient) -> None:
    """Register every Option D resumable job handler on ``scheduler``."""
    scheduler.register(
        "system.self_test", lambda ctx: handle_self_test(ctx, gpu), queue="cpu", max_attempts=3
    )
    scheduler.register("asset.ingest", handle_asset_ingest, queue="cpu", max_attempts=3)
    scheduler.register("model.install", handle_model_install, queue="cpu", max_attempts=6)
    scheduler.register("model.import", handle_model_import, queue="cpu", max_attempts=2)
    scheduler.register("ai.run", lambda ctx: handle_ai_run(ctx, gpu), queue="gpu", max_attempts=3)
    scheduler.register("v1.ai", lambda ctx: handle_v1_ai(ctx, gpu), queue="gpu", max_attempts=3)
    scheduler.register("flow.run", lambda ctx: handle_flow_run(ctx, gpu), queue="cpu", max_attempts=2)
    scheduler.register("forge.dataset", handle_forge_dataset, queue="cpu", max_attempts=3)
    scheduler.register(
        "forge.train", lambda ctx: handle_forge_train(ctx, gpu, scheduler), queue="gpu", max_attempts=3
    )
    scheduler.register(
        "forge.publish", lambda ctx: handle_forge_publish(ctx, gpu), queue="gpu", max_attempts=3
    )
    scheduler.register("forge.export", lambda ctx: handle_forge_export(ctx, gpu), queue="gpu", max_attempts=3)
