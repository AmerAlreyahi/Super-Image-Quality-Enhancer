"""Versioned /api/v1/ HTTP & SSE routes for Lucidra and CLI clients."""

import asyncio
import base64
import contextlib
import hashlib
import json
import re
import tempfile
import time
import uuid
from collections.abc import AsyncIterator
from datetime import timedelta
from pathlib import Path
from typing import Annotated, Any, Literal

import numpy as np
from fastapi import APIRouter, File, Form, Header, Query, Request, Response, UploadFile, status
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from siqe.activities.ai import TORCH_ARCHS, V1AiRunRequest
from siqe.ai.fake import fake_faces, fake_tags, fake_text_bias, fake_vectors
from siqe.ai.governor import Calibration
from siqe.ai.manifest import CLIP_MODEL_ID, FACE_MODEL_ID, MODELS, MODELS_BY_ID, ModelSpec
from siqe.ai.plan import current_device, plan_run
from siqe.ai.registry import get_spec, require_installed
from siqe.api.deps import EventsDep, SchedulerDep, SessionDep, SettingsDep
from siqe.api.v1.schemas import (
    V1AnalyzeItemOut,
    V1AnalyzeOut,
    V1CapabilitiesOut,
    V1DeviceInfo,
    V1EmbeddingsOut,
    V1EmbedItemOut,
    V1EmbedModelOut,
    V1HealthOut,
    V1InputModes,
    V1InputOut,
    V1JobCreateIn,
    V1JobLinksOut,
    V1JobListOut,
    V1JobOut,
    V1LimitsOut,
    V1ModelInfo,
    V1OutputFileOut,
    V1PathRootInfo,
    V1PlanOut,
    V1ServerInfo,
    V1TagScoreOut,
    V1TaskInfo,
    V1TextEmbedIn,
)
from siqe.auth.keys import KeyCheck, require_scope
from siqe.core.config import Settings
from siqe.core.errors import AppError
from siqe.db.base import utcnow
from siqe.db.models import AiModel, Job, JobState, ModelStatus, V1Input, WorkerHeartbeat
from siqe.imaging.formats import OUTPUT_FORMATS
from siqe.imaging.io import inspect
from siqe.jobs.records import get_job
from siqe.jobs.service import (
    cancel_v1_job,
    check_idempotency,
    create_v1_ai_job,
    delete_v1_job,
    list_v1_jobs,
    request_digest,
)
from siqe.library import embedder
from siqe.library.embedder import clip_pixels
from siqe.library.faces import detector_ready
from siqe.storage.store import get_store
from siqe.storage.v1 import parse_path_roots, resolve_shared_path, v1_input_path, v1_output_file
from siqe.system.resources import gpu_devices, snapshot

router = APIRouter(prefix="/v1", tags=["v1"])

_SHA_RE = re.compile(r"^sha256:([0-9a-f]{64})$")
_TASK_TO_INTERNAL = {"face_restore": "face"}
_INTERNAL_TO_TASK = {"face": "face_restore"}
_EMBED_BATCH_MAX = 64
_EMBED_MAX_SIDE = 512


def _parse_sha(input_id: str) -> str:
    match = _SHA_RE.match(input_id)
    if not match:
        raise AppError(
            "request.invalid",
            "Input id must be formatted as 'sha256:<64 hex chars>'.",
            status=422,
            title="Invalid input id",
        )
    return match.group(1)


def _caller_key_id(request: Request) -> uuid.UUID | None:
    key: KeyCheck | None = request.scope.get("state", {}).get("api_key")
    return key.key_id if key is not None else None


def _job_to_v1(job: Job, settings: Settings) -> V1JobOut:
    jid = str(job.id)
    params = job.params or {}
    result = job.result or {}
    outputs: list[V1OutputFileOut] = []
    for raw_out in result.get("outputs", []):
        name = str(raw_out["name"])
        outputs.append(
            V1OutputFileOut(
                name=name,
                media_type=str(raw_out["media_type"]),
                bytes=int(raw_out["bytes"]),
                sha256=str(raw_out["sha256"]),
                width=int(raw_out["width"]),
                height=int(raw_out["height"]),
                href=f"/api/v1/jobs/{jid}/outputs/{name}",
            )
        )
    plan_raw = params.get("plan")
    plan_out = V1PlanOut.model_validate(plan_raw) if isinstance(plan_raw, dict) else None
    expires_at = (
        job.finished_at + timedelta(days=settings.output_retention_days)
        if job.finished_at is not None
        else None
    )
    client_meta = params.get("client")
    return V1JobOut(
        id=jid,
        state=job.state.value,
        task=str(params.get("task", job.kind)),
        model=str(params.get("model", "")),
        progress=round(job.progress or 0.0, 4),
        message=job.message or "",
        plan=plan_out,
        queue_position=0 if job.state == JobState.queued else None,
        links=V1JobLinksOut(self=f"/api/v1/jobs/{jid}", events=f"/api/v1/jobs/{jid}/events"),
        outputs=outputs,
        provenance=result.get("provenance"),
        client=client_meta if isinstance(client_meta, dict) else None,
        error=job.error,
        expires_at=expires_at,
    )


def _encode_vectors(vectors: np.ndarray, encoding: str) -> list[list[float] | str]:
    if encoding == "f16-b64":
        return [base64.b64encode(vec.astype(np.float16).tobytes()).decode("ascii") for vec in vectors]
    return [[round(float(x), 6) for x in vec] for vec in vectors]


# ------------------------------------------------------------------ health & capabilities


@router.get("/health", response_model=V1HealthOut, summary="Liveness check (no auth required)")
async def v1_health() -> V1HealthOut:
    return V1HealthOut()


@router.get(
    "/capabilities",
    response_model=V1CapabilitiesOut,
    summary="Server devices, tasks, installed models, path roots and limits",
)
async def v1_capabilities(
    request: Request,
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
) -> V1CapabilitiesOut | Response:
    devices: list[V1DeviceInfo] = []
    online_gpu: WorkerHeartbeat | None = None
    local_gpus = await asyncio.to_thread(gpu_devices)
    if local_gpus:
        g0 = local_gpus[0]
        devices.append(
            V1DeviceInfo(
                id="cuda:0",
                kind="gpu",
                name=str(g0.get("name", "GPU")),
                vram_mb=int(g0.get("memory_total_bytes", 0)) // (1024 * 1024) or None,
                vram_free_mb=int(g0.get("memory_free_bytes", 0)) // (1024 * 1024) or None,
            )
        )
    else:
        cutoff = utcnow() - timedelta(seconds=settings.worker_heartbeat_seconds * 3)
        workers = list((await session.execute(select(WorkerHeartbeat))).scalars())
        online_gpu = next(
            (
                w
                for w in workers
                if w.kind == "gpu" and w.last_seen >= cutoff and (w.info.get("torch") or {}).get("cuda")
            ),
            None,
        )
        if online_gpu is not None:
            gpus = online_gpu.info.get("gpus") or []
            if gpus:
                g0 = gpus[0]
                devices.append(
                    V1DeviceInfo(
                        id="cuda:0",
                        kind="gpu",
                        name=str(g0.get("name", "GPU")),
                        vram_mb=int(g0.get("memory_total_bytes", 0)) // (1024 * 1024) or None,
                        vram_free_mb=int(g0.get("memory_free_bytes", 0)) // (1024 * 1024) or None,
                    )
                )
    sys_info = await asyncio.to_thread(snapshot, settings.data_dir)
    devices.append(
        V1DeviceInfo(
            id="cpu",
            kind="cpu",
            name="CPU",
            cores=int(sys_info["cpu"]["usable_cores"]),
            ram_mb=int(sys_info["memory"]["total_bytes"]) // (1024 * 1024),
        )
    )

    installed_rows = {
        row.id: row
        for row in (
            await session.execute(select(AiModel).where(AiModel.status == ModelStatus.installed))
        ).scalars()
    }
    by_task: dict[str, list[V1ModelInfo]] = {}
    defaults: dict[str, str] = {}
    has_gpu = bool(local_gpus) or online_gpu is not None
    for spec in MODELS:
        v1_task = _INTERNAL_TO_TASK.get(spec.task, spec.task)
        version_sha = spec.weights.sha256[:12] if spec.files else "unknown"
        is_installed = True if settings.fake_models else spec.id in installed_rows
        dev_list = ["cuda:0", "cpu"] if (has_gpu and spec.arch in TORCH_ARCHS) else ["cpu"]
        params: dict[str, Any] = {}
        if spec.task == "upscale":
            params["restore_faces"] = {"type": "boolean", "default": False}
        info = V1ModelInfo(
            id=spec.id,
            name=spec.name,
            version=f"sha256:{version_sha}",
            scale=spec.scale,
            installed=is_installed,
            devices=dev_list,
            license=spec.license,
            source="catalog",
            params=params,
            dims=512 if spec.task == "embed" else None,
            input_px=224 if spec.task == "embed" else None,
        )
        by_task.setdefault(v1_task, []).append(info)
        if spec.recommended or v1_task not in defaults:
            defaults[v1_task] = spec.id

    tasks = [
        V1TaskInfo(
            task=task_name,
            inputs=["image", "mask"] if task_name == "erase" else ["image"],
            models=models_list,
            default_model=defaults.get(task_name),
        )
        for task_name, models_list in by_task.items()
    ]
    roots = parse_path_roots(settings.path_roots)
    if settings.fake_models:
        analyze = ["tags", "faces"]
    else:
        tags_ready, faces_ready = await asyncio.gather(
            asyncio.to_thread(embedder.installed),
            asyncio.to_thread(detector_ready),
        )
        analyze = []
        if tags_ready:
            analyze.append("tags")
        if faces_ready:
            analyze.append("faces")

    instance_id = hashlib.sha256(str(settings.data_dir.resolve()).encode()).hexdigest()[:12]
    payload = V1CapabilitiesOut(
        server=V1ServerInfo(version=settings.version, instance_id=instance_id),
        devices=devices,
        tasks=tasks,
        analyze=analyze,
        input_modes=V1InputModes(
            upload=True,
            path_roots=[
                V1PathRootInfo(id=r.id, label=r.label, read_only=r.read_only) for r in roots.values()
            ],
        ),
        limits=V1LimitsOut(
            max_upload_mb=settings.max_upload_mb,
            max_input_megapixels=settings.max_input_megapixels,
            max_output_megapixels=settings.max_output_megapixels,
            max_active_jobs_per_key=settings.max_active_jobs_per_key,
            embed_batch_max=_EMBED_BATCH_MAX,
            embed_max_side_px=_EMBED_MAX_SIDE,
        ),
        retention={
            "inputs_hours": settings.input_retention_hours,
            "outputs_days": settings.output_retention_days,
        },
    )
    etag = f'"v1-{hashlib.sha256(payload.model_dump_json().encode()).hexdigest()[:16]}"'
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers={"ETag": etag})
    response.headers["ETag"] = etag
    return payload


# ------------------------------------------------------------------ inputs


@router.head(
    "/inputs/{input_id}",
    dependencies=[require_scope("run")],
    summary="Check whether a content-addressed input already exists on the server",
)
async def v1_head_input(input_id: str, session: SessionDep) -> Response:
    sha = _parse_sha(input_id)
    row = (await session.execute(select(V1Input).where(V1Input.sha256 == sha))).scalar_one_or_none()
    if row is None or not await asyncio.to_thread(Path(row.storage_path).is_file):
        raise AppError("input.not_found", f"No input {input_id}.", status=404, title="Input not found")
    if row.expires_at < utcnow():
        raise AppError("input.expired", f"Input {input_id} expired.", status=410, title="Input expired")
    return Response(status_code=status.HTTP_200_OK)


def _place_input_file(staged_path: Path, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        staged_path.unlink(missing_ok=True)
    else:
        staged_path.replace(target)


@router.put(
    "/inputs/{input_id}",
    response_model=V1InputOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[require_scope("run")],
    summary="Upload raw image bytes keyed by SHA-256 (no previews or indexing)",
)
async def v1_put_input(
    input_id: str,
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
) -> V1InputOut:
    expected_sha = _parse_sha(input_id)
    store = get_store()
    await asyncio.to_thread(store.ensure_space, settings)
    staged = await store.receive(request.stream(), settings.max_upload_mb * 1024 * 1024)
    try:
        if staged.sha256 != expected_sha:
            raise AppError(
                "input.hash_mismatch",
                f"Uploaded bytes have SHA-256 {staged.sha256}, expected {expected_sha}.",
                status=422,
                title="Hash mismatch",
                fix="Recompute the file's SHA-256 and upload again.",
            )
        info = await asyncio.to_thread(inspect, staged.path, max_megapixels=settings.max_input_megapixels)
        ext = OUTPUT_FORMATS[info.format].extension if info.format in OUTPUT_FORMATS else f".{info.format}"
        target = v1_input_path(settings.data_dir, expected_sha, ext)
        await asyncio.to_thread(_place_input_file, staged.path, target)
    except BaseException:
        await asyncio.to_thread(staged.path.unlink, missing_ok=True)
        raise

    w, h = info.oriented_size
    expires_at = utcnow() + timedelta(hours=settings.input_retention_hours)

    def _apply_v1_input(entry: V1Input) -> None:
        entry.width = w
        entry.height = h
        entry.format = info.format
        entry.bit_depth = info.bit_depth
        entry.has_alpha = info.has_alpha
        entry.size_bytes = staged.size_bytes
        entry.extension = ext
        entry.storage_path = str(target)
        entry.expires_at = expires_at

    row = (await session.execute(select(V1Input).where(V1Input.sha256 == expected_sha))).scalar_one_or_none()
    if row is None:
        try:
            nested = session.begin_nested() if hasattr(session, "begin_nested") else contextlib.nullcontext()
            async with nested:
                row = V1Input(
                    sha256=expected_sha,
                    width=w,
                    height=h,
                    format=info.format,
                    bit_depth=info.bit_depth,
                    has_alpha=info.has_alpha,
                    size_bytes=staged.size_bytes,
                    extension=ext,
                    storage_path=str(target),
                    expires_at=expires_at,
                )
                session.add(row)
                await session.flush()
        except IntegrityError:
            row = (await session.execute(select(V1Input).where(V1Input.sha256 == expected_sha))).scalar_one()
            _apply_v1_input(row)
            await session.flush()
    else:
        _apply_v1_input(row)
        await session.flush()
    return V1InputOut(
        id=f"sha256:{expected_sha}",
        width=w,
        height=h,
        format=info.format,
        bytes=staged.size_bytes,
        expires_at=expires_at,
    )


# ------------------------------------------------------------------ jobs & outputs


def _resolve_model_for_task(task: str, model_id: str) -> ModelSpec:
    internal_task = _TASK_TO_INTERNAL.get(task, task)
    if model_id != "auto":
        spec = get_spec(model_id)
        if spec.task != internal_task:
            raise AppError(
                "request.invalid",
                f"Model '{model_id}' runs '{spec.task}', not '{task}'.",
                status=422,
                title="Wrong model for task",
            )
        return spec
    candidates = [m for m in MODELS if m.task == internal_task]
    if not candidates:
        raise AppError("model.not_found", f"No model available for task '{task}'.", status=404)
    return next((m for m in candidates if m.recommended), candidates[0])


async def _resolve_input_meta(
    session: AsyncSession, body: V1JobCreateIn, settings: Settings
) -> tuple[Path, int, int, int, bool]:
    if body.input.id:
        sha = _parse_sha(body.input.id)
        row = (await session.execute(select(V1Input).where(V1Input.sha256 == sha))).scalar_one_or_none()
        if row is None or not await asyncio.to_thread(Path(row.storage_path).is_file):
            raise AppError(
                "input.not_found", f"No input {body.input.id}.", status=404, title="Input not found"
            )
        if row.expires_at < utcnow():
            raise AppError(
                "input.expired", f"Input {body.input.id} expired.", status=410, title="Input expired"
            )
        return Path(row.storage_path), row.width, row.height, row.bit_depth, row.has_alpha
    if body.input.path:
        roots = parse_path_roots(settings.path_roots)
        target = await asyncio.to_thread(
            resolve_shared_path, roots, body.input.path.root, body.input.path.rel
        )
        info = await asyncio.to_thread(inspect, target, max_megapixels=settings.max_input_megapixels)
        w, h = info.oriented_size
        return target, w, h, info.bit_depth, info.has_alpha
    raise AppError(
        "request.invalid",
        "Provide either 'input.id' or 'input.path'.",
        status=422,
        title="Missing input",
    )


@router.post(
    "/jobs",
    response_model=V1JobOut,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[require_scope("run")],
    summary="Create a /api/v1 AI job (supports Idempotency-Key and dry_run)",
)
async def v1_create_job(
    body: V1JobCreateIn,
    request: Request,
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
    scheduler: SchedulerDep,
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> V1JobOut | JSONResponse:
    key_id = _caller_key_id(request)
    req_hash = request_digest(body.model_dump(mode="json")) if idempotency_key else None
    if idempotency_key and req_hash and not body.dry_run:
        existing = await check_idempotency(session, idempotency_key, key_id, req_hash)
        if existing is not None:
            return JSONResponse(_job_to_v1(existing, settings).model_dump(mode="json"), status_code=200)

    if body.task == "embed":
        raise AppError(
            "request.invalid",
            "Use POST /api/v1/embeddings/image or /embeddings/text for embeddings.",
            status=422,
            title="Synchronous task",
        )
    spec = _resolve_model_for_task(body.task, body.model)
    calibs: dict[str, Any] = {}
    if not settings.fake_models:
        row = await require_installed(session, spec)
        calibs = row.calibration or {}
    restore_faces = bool(body.params.get("restore_faces", False)) and spec.task == "upscale"
    if restore_faces and not settings.fake_models:
        await require_installed(session, get_spec(FACE_MODEL_ID))

    input_path, w, h, bit_depth, has_alpha = await _resolve_input_meta(session, body, settings)
    mask = body.params.get("mask")
    if spec.task == "erase" and not body.dry_run and not isinstance(mask, dict):
        raise AppError("erase.mask_required", "Provide 'params.mask' for erase jobs.", status=422)

    device_pref: Literal["auto", "cpu"] = "cpu" if body.params.get("device") == "cpu" else "auto"
    device = await current_device(session, device_pref, settings.worker_heartbeat_seconds)
    plan = plan_run(
        spec,
        width=w,
        height=h,
        bit_depth=bit_depth,
        has_alpha=has_alpha,
        device=device,
        calibration=Calibration.from_dict(calibs.get(device.key)),
        reserve_mb=settings.gpu_vram_reserve_mb,
        restore_faces=restore_faces,
    )
    if plan["output_megapixels"] > settings.max_output_megapixels:
        raise AppError(
            "ai.output_too_large",
            f"Output would be {plan['output_megapixels']:,.0f} MP; "
            f"limit is {settings.max_output_megapixels:,}.",
            status=422,
        )
    est_s = round(
        max(1.0, (w * h / 1e6) * (spec.seconds_per_mp or (2.0 if plan["device"] == "cuda" else 20.0))),
        1,
    )
    v1_plan = V1PlanOut(
        output_width=int(plan["output_width"]),
        output_height=int(plan["output_height"]),
        output_megapixels=float(plan["output_megapixels"]),
        device="cuda:0" if plan["device"] == "cuda" else "cpu",
        tiles=int(plan["tiles"]),
        estimated_seconds=est_s,
        disk_bytes=int(plan["disk_bytes"]),
        warnings=list(plan.get("warnings", [])),
    )

    if body.dry_run:
        return JSONResponse(
            V1JobOut(
                id="dry_run",
                state="dry_run",
                task=body.task,
                model=spec.id,
                plan=v1_plan,
                links=V1JobLinksOut(self="/api/v1/jobs", events="/api/v1/events"),
            ).model_dump(mode="json"),
            status_code=200,
        )

    get_store().ensure_space(settings, int(plan["disk_bytes"]))
    ai_req = V1AiRunRequest(
        input_path=str(input_path),
        model_id=spec.id,
        device=device_pref,
        restore_faces=restore_faces,
        mask=mask if isinstance(mask, dict) and spec.task == "erase" else None,
        output_format=body.output.format,
        strip_metadata=body.output.strip_metadata,
        on_cpu=spec.arch not in TORCH_ARCHS,
        width=w,
        height=h,
        bit_depth=bit_depth,
        has_alpha=has_alpha,
        client_ref=body.client.ref if body.client else None,
    )
    job = await create_v1_ai_job(
        session,
        scheduler,
        settings,
        title=f"v1 {body.task} with {spec.name}",
        params={
            "task": body.task,
            "model": spec.id,
            "plan": v1_plan.model_dump(mode="json"),
            "client": body.client.model_dump(mode="json") if body.client else None,
        },
        request=ai_req,
        priority=body.priority,
        client_ref=body.client.ref if body.client else None,
        key_id=key_id,
        idem_key=idempotency_key,
        req_hash=req_hash,
    )
    response.headers["Location"] = f"/api/v1/jobs/{job.id}"
    return _job_to_v1(job, settings)


@router.get(
    "/jobs",
    response_model=V1JobListOut,
    dependencies=[require_scope("run")],
    summary="List /api/v1 jobs for the caller key",
)
async def v1_list_jobs(
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    client_ref: str | None = Query(default=None),
    state: JobState | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
) -> V1JobListOut:
    jobs = await list_v1_jobs(
        session, key_id=_caller_key_id(request), client_ref=client_ref, state=state, limit=limit
    )
    return V1JobListOut(jobs=[_job_to_v1(j, settings) for j in jobs])


@router.get(
    "/jobs/{job_id}",
    response_model=V1JobOut,
    dependencies=[require_scope("run")],
    summary="Get /api/v1 job status and outputs",
)
async def v1_get_job(
    job_id: uuid.UUID,
    request: Request,
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
) -> V1JobOut:
    job = await get_job(session, job_id)
    key_id = _caller_key_id(request)
    if key_id is not None and job.key_id not in (None, key_id):
        raise AppError("job.not_found", f"No job with id {job_id}.", status=404, title="Job not found")
    if not job.state.is_final:
        retry = (
            "1"
            if job.state == JobState.running and job.progress >= 0.7
            else ("3" if job.state == JobState.running else "5")
        )
        response.headers["Retry-After"] = retry
    return _job_to_v1(job, settings)


@router.post(
    "/jobs/{job_id}/cancel",
    response_model=V1JobOut,
    dependencies=[require_scope("run")],
    summary="Cancel a /api/v1 job (202 if cancelling, 200 if already finished)",
)
async def v1_cancel_job(
    job_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    scheduler: SchedulerDep,
) -> JSONResponse:
    job, cancelling = await cancel_v1_job(session, scheduler, job_id, key_id=_caller_key_id(request))
    return JSONResponse(
        _job_to_v1(job, settings).model_dump(mode="json"),
        status_code=status.HTTP_202_ACCEPTED if cancelling else status.HTTP_200_OK,
    )


@router.delete(
    "/jobs/{job_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[require_scope("run")],
    summary="Delete a /api/v1 job and its output files",
)
async def v1_delete_job(
    job_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    scheduler: SchedulerDep,
) -> Response:
    await delete_v1_job(session, scheduler, settings, job_id, key_id=_caller_key_id(request))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _parse_range(header: str, size: int) -> tuple[int, int] | None:
    match = re.match(r"^bytes=(\d*)-(\d*)$", header.strip())
    if not match:
        return None
    s_raw, e_raw = match.groups()
    if not s_raw and not e_raw:
        return None
    if s_raw and e_raw:
        start, end = int(s_raw), min(int(e_raw), size - 1)
    elif s_raw:
        start, end = int(s_raw), size - 1
    else:
        suffix = int(e_raw)
        start, end = max(0, size - suffix), size - 1
    if start < 0 or start > end or start >= size:
        return None
    return start, end


@router.get(
    "/jobs/{job_id}/outputs/{name}",
    dependencies=[require_scope("run")],
    summary="Stream a /api/v1 output file with ETag and Range support",
)
async def v1_download_output(
    job_id: uuid.UUID,
    name: str,
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
) -> Response:
    job = await get_job(session, job_id)
    key_id = _caller_key_id(request)
    if key_id is not None and job.key_id not in (None, key_id):
        raise AppError("job.not_found", f"No job with id {job_id}.", status=404, title="Job not found")
    path = v1_output_file(settings.data_dir, job_id, name)
    file_size = path.stat().st_size
    outputs = (job.result or {}).get("outputs", [])
    meta: dict[str, Any] = next((o for o in outputs if o.get("name") == name), {})
    etag = f'"{meta.get("sha256", path.stat().st_mtime_ns)}"'
    media_type = str(meta.get("media_type", "application/octet-stream"))

    range_header = request.headers.get("range")
    start, end = 0, max(0, file_size - 1)
    partial = False
    if range_header and file_size > 0:
        parsed = _parse_range(range_header, file_size)
        if parsed is None:
            return Response(
                status_code=status.HTTP_416_RANGE_NOT_SATISFIABLE,
                headers={"Content-Range": f"bytes */{file_size}"},
            )
        start, end = parsed
        partial = True

    length = (end - start + 1) if file_size > 0 else 0

    def _iter_file() -> Any:
        remaining = length
        with path.open("rb") as fh:
            fh.seek(start)
            while remaining > 0:
                chunk = fh.read(min(262_144, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk

    headers = {
        "Accept-Ranges": "bytes",
        "Content-Length": str(length),
        "ETag": etag,
    }
    if partial:
        headers["Content-Range"] = f"bytes {start}-{end}/{file_size}"
    return StreamingResponse(
        _iter_file(),
        status_code=status.HTTP_206_PARTIAL_CONTENT if partial else status.HTTP_200_OK,
        media_type=media_type,
        headers=headers,
    )


# ------------------------------------------------------------------ SSE events


def _sse_format(event_name: str, data: dict[str, Any], event_id: int | None = None) -> str:
    lines: list[str] = [f"event: {event_name}"]
    if event_id is not None:
        lines.append(f"id: {event_id}")
    lines.append(f"data: {json.dumps(data, default=str, separators=(',', ':'))}")
    return "\n".join(lines) + "\n\n"


def _v1_event_payload(raw_data: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": raw_data.get("id"),
        "state": raw_data.get("state"),
        "progress": raw_data.get("progress", 0.0),
        "stage": raw_data.get("message", ""),
    }
    res = raw_data.get("result") or {}
    if isinstance(res, dict) and "outputs" in res:
        out["outputs"] = res["outputs"]
    if raw_data.get("error"):
        out["error"] = raw_data["error"]
    return out


async def _sse_stream(
    request: Request,
    hub: EventsDep,
    job_filter: set[str] | None,
    last_event_id: int | None,
) -> AsyncIterator[str]:
    queue = hub.subscribe()
    last_sent: dict[str, float] = {}
    last_sent_id = last_event_id or 0
    try:
        if last_event_id is not None:
            for eid, ev in hub.replay_since(last_event_id):
                if eid > last_sent_id:
                    last_sent_id = eid
                if ev.get("type") != "job.updated":
                    continue
                data = ev.get("data") or {}
                jid = str(data.get("id", ""))
                if job_filter is not None and jid not in job_filter:
                    continue
                yield _sse_format("job", _v1_event_payload(data), event_id=eid)
        while not await request.is_disconnected():
            try:
                ev = await asyncio.wait_for(queue.get(), timeout=15.0)
            except TimeoutError:
                yield ": keep-alive\n\n"
                continue
            raw_eid = ev.get("_event_id")
            if isinstance(raw_eid, int):
                if raw_eid <= last_sent_id:
                    continue
                last_sent_id = raw_eid
            if ev.get("type") != "job.updated":
                continue
            data = ev.get("data") or {}
            jid = str(data.get("id", ""))
            if job_filter is not None and jid not in job_filter:
                continue
            state = str(data.get("state", ""))
            now = time.monotonic()
            # Coalesce progress events to at most 4/s per job; always emit terminal states.
            if state not in ("succeeded", "failed", "cancelled") and now - last_sent.get(jid, 0.0) < 0.25:
                continue
            last_sent[jid] = now
            yield _sse_format(
                "job", _v1_event_payload(data), event_id=int(raw_eid) if raw_eid is not None else None
            )
    finally:
        hub.unsubscribe(queue)


@router.get(
    "/events",
    dependencies=[require_scope("run")],
    summary="Server-Sent Events stream for /api/v1 jobs",
)
async def v1_events(
    request: Request,
    hub: EventsDep,
    jobs: str | None = Query(default=None, description="Comma-separated job IDs to filter."),
    last_event_id_hdr: Annotated[str | None, Header(alias="Last-Event-ID")] = None,
) -> StreamingResponse:
    job_filter = {j.strip() for j in jobs.split(",") if j.strip()} if jobs else None
    last_id = int(last_event_id_hdr) if (last_event_id_hdr and last_event_id_hdr.isdigit()) else None
    return StreamingResponse(
        _sse_stream(request, hub, job_filter, last_id),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get(
    "/jobs/{job_id}/events",
    dependencies=[require_scope("run")],
    summary="Server-Sent Events stream for a single /api/v1 job",
)
async def v1_job_events(
    job_id: uuid.UUID,
    request: Request,
    hub: EventsDep,
    last_event_id_hdr: Annotated[str | None, Header(alias="Last-Event-ID")] = None,
) -> StreamingResponse:
    last_id = int(last_event_id_hdr) if (last_event_id_hdr and last_event_id_hdr.isdigit()) else None
    return StreamingResponse(
        _sse_stream(request, hub, {str(job_id)}, last_id),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ------------------------------------------------------------------ embeddings & analyze


def _require_clip_model(model: str, *, fake: bool = False) -> ModelSpec:
    if model != CLIP_MODEL_ID:
        raise AppError("model.not_found", f"Unknown embedding model '{model}'.", status=404)
    if not fake and not embedder.installed():
        raise AppError(
            "model.not_installed",
            "The CLIP search model is not downloaded yet.",
            status=409,
            title="Model not installed",
            fix=f"Install {CLIP_MODEL_ID} in AI Lab or via POST /api/models/{CLIP_MODEL_ID}/install.",
        )
    return MODELS_BY_ID[CLIP_MODEL_ID]


@router.post(
    "/embeddings/text",
    response_model=V1EmbeddingsOut,
    dependencies=[require_scope("embed")],
    summary="Embed one or more search text queries using CLIP",
)
async def v1_embed_text(body: V1TextEmbedIn, settings: SettingsDep) -> V1EmbeddingsOut:
    spec = _require_clip_model(body.model, fake=settings.fake_models)
    if settings.fake_models:
        vecs = fake_vectors([t.encode("utf-8") for t in body.texts])
    else:
        vecs = await asyncio.to_thread(embedder.encode_text, body.texts)
    if body.normalize:
        norms = np.linalg.norm(vecs, axis=1, keepdims=True)
        vecs = vecs / np.maximum(norms, 1e-12)
    encoded = _encode_vectors(vecs, body.encoding)
    return V1EmbeddingsOut(
        model=spec.id,
        model_version=f"sha256:{spec.weights.sha256[:12]}",
        dims=512,
        encoding=body.encoding,
        items=[V1EmbedItemOut(ref=str(i), vector=v) for i, v in enumerate(encoded)],
    )


@router.get(
    "/embeddings/models/{model_id}",
    response_model=V1EmbedModelOut,
    dependencies=[require_scope("embed")],
    summary="Return embedding model metadata and text_bias vector",
)
async def v1_embed_model_info(model_id: str, settings: SettingsDep) -> V1EmbedModelOut:
    spec = _require_clip_model(model_id, fake=settings.fake_models)
    bias = fake_text_bias() if settings.fake_models else await asyncio.to_thread(embedder.text_bias)
    return V1EmbedModelOut(
        model=spec.id,
        model_version=f"sha256:{spec.weights.sha256[:12]}",
        dims=512,
        input_px=224,
        text_bias=[round(float(x), 6) for x in bias],
    )


async def _load_batch_clips(
    files: list[UploadFile], max_side: int, *, fake: bool = False
) -> tuple[list[str], list[tuple[int, np.ndarray | bytes]], dict[int, dict[str, Any]]]:
    if len(files) > _EMBED_BATCH_MAX:
        raise AppError(
            "request.invalid",
            f"At most {_EMBED_BATCH_MAX} files per batch; got {len(files)}.",
            status=422,
        )
    refs: list[str] = []
    valid: list[tuple[int, np.ndarray | bytes]] = []
    errors: dict[int, dict[str, Any]] = {}
    with tempfile.TemporaryDirectory(prefix="siqe-v1-batch-") as tmp:
        tmp_dir = Path(tmp)
        for idx, upload in enumerate(files):
            ref = upload.filename or str(idx)
            refs.append(ref)
            data = await upload.read()
            if not data:
                errors[idx] = {"code": "upload.empty", "detail": "Empty file."}
                continue
            path = tmp_dir / f"item-{idx}"
            await asyncio.to_thread(path.write_bytes, data)
            try:
                info = await asyncio.to_thread(inspect, path)
                w, h = info.oriented_size
                if max(w, h) > max_side:
                    errors[idx] = {
                        "code": "image.too_large",
                        "detail": f"Image side {max(w, h)} exceeds {max_side} px thumbnail limit.",
                    }
                    continue
                if fake:
                    valid.append((idx, data))
                else:
                    pixels = await asyncio.to_thread(clip_pixels, path)
                    valid.append((idx, pixels))
            except AppError as exc:
                errors[idx] = {"code": exc.code, "detail": exc.detail}
            except Exception as exc:
                errors[idx] = {"code": "image.unreadable", "detail": str(exc)}
    return refs, valid, errors


@router.post(
    "/embeddings/image",
    response_model=V1EmbeddingsOut,
    dependencies=[require_scope("embed")],
    summary="Embed a batch of image thumbnails (≤ 64 files, ≤ 512 px)",
)
async def v1_embed_images(
    files: Annotated[list[UploadFile], File(...)],
    settings: SettingsDep,
    model: Annotated[str, Form()] = CLIP_MODEL_ID,
    encoding: Annotated[str, Form()] = "f32",
) -> V1EmbeddingsOut:
    spec = _require_clip_model(model, fake=settings.fake_models)
    enc: str = "f16-b64" if encoding == "f16-b64" else "f32"
    refs, valid, errors = await _load_batch_clips(files, _EMBED_MAX_SIDE, fake=settings.fake_models)
    vectors_by_idx: dict[int, list[float] | str] = {}
    if valid:
        if settings.fake_models:
            vecs = fake_vectors([bytes(raw) for _, raw in valid if isinstance(raw, bytes)])
        else:
            vecs = await asyncio.to_thread(
                embedder.encode_images, np.stack([px for _, px in valid if isinstance(px, np.ndarray)])
            )
        encoded = _encode_vectors(vecs, enc)
        for (idx, _), vec in zip(valid, encoded, strict=True):
            vectors_by_idx[idx] = vec
    items = [
        V1EmbedItemOut(ref=ref, vector=vectors_by_idx.get(i), error=errors.get(i))
        for i, ref in enumerate(refs)
    ]
    return V1EmbeddingsOut(
        model=spec.id,
        model_version=f"sha256:{spec.weights.sha256[:12]}",
        dims=512,
        encoding="f16-b64" if enc == "f16-b64" else "f32",
        items=items,
    )


@router.post(
    "/analyze",
    response_model=V1AnalyzeOut,
    dependencies=[require_scope("embed")],
    summary="Return zero-shot CLIP tags and/or face detections for uploaded thumbnails",
)
async def v1_analyze(
    files: Annotated[list[UploadFile], File(...)],
    settings: SettingsDep,
    want: Annotated[str, Form()] = "tags",
) -> V1AnalyzeOut:
    wants = {part.strip().lower() for part in want.split(",") if part.strip()}
    want_tags = "tags" in wants
    want_faces = "faces" in wants
    if want_tags:
        _require_clip_model(CLIP_MODEL_ID, fake=settings.fake_models)
    refs, valid, errors = await _load_batch_clips(files, 1280, fake=settings.fake_models)
    tags_by_idx: dict[int, list[V1TagScoreOut]] = {}
    faces_by_idx: dict[int, list[Any]] = {}
    if valid:
        if settings.fake_models:
            for idx, raw in valid:
                raw_bytes = raw if isinstance(raw, bytes) else raw.tobytes()
                if want_tags:
                    tags_by_idx[idx] = [V1TagScoreOut(**t) for t in fake_tags(raw_bytes)]
                if want_faces:
                    faces_by_idx[idx] = fake_faces(raw_bytes)
        elif want_tags:
            vecs = await asyncio.to_thread(
                embedder.encode_images, np.stack([px for _, px in valid if isinstance(px, np.ndarray)])
            )
            scored = await asyncio.to_thread(embedder.tags_with_scores, vecs)
            for (idx, _), pairs in zip(valid, scored, strict=True):
                tags_by_idx[idx] = [V1TagScoreOut(tag=tag, score=round(score, 4)) for tag, score in pairs]
    items = [
        V1AnalyzeItemOut(
            ref=ref,
            tags=tags_by_idx.get(i, []),
            faces=faces_by_idx.get(i, []),
            error=errors.get(i),
        )
        for i, ref in enumerate(refs)
    ]
    return V1AnalyzeOut(items=items)
