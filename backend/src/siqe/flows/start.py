"""Creating a flow run and its items, and starting its workflow."""

import uuid
from datetime import timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from temporalio.client import Client

from siqe.core.config import CPU_TASK_QUEUE, get_settings
from siqe.core.errors import AppError
from siqe.db.base import utcnow
from siqe.db.models import Asset, Flow, FlowRun, FlowRunItem, ItemState, Job, JobState, RunKind
from siqe.flows.document import FlowDocument, check
from siqe.flows.records import publish_run, run_folder
from siqe.jobs.start import create_job

RUN_TIMEOUT = timedelta(days=30)
MAX_ITEMS = 20_000


async def require_models(session: AsyncSession, document: dict[str, Any]) -> None:
    """Refuse a run up front when an AI block's model isn't downloaded, instead of failing every image."""
    from siqe.ai.manifest import FACE_MODEL_ID
    from siqe.ai.registry import get_spec, require_installed
    from siqe.flows.catalog import NODES_BY_TYPE

    needed: list[str] = []
    for node in document.get("nodes", []):
        spec = NODES_BY_TYPE.get(node.get("type", ""))
        if spec is None or not spec.ai:
            continue
        params = node.get("params") or {}
        if params.get("model"):
            needed.append(str(params["model"]))
        if params.get("restore_faces"):
            needed.append(FACE_MODEL_ID)
    for model_id in dict.fromkeys(needed):
        await require_installed(session, get_spec(model_id))


def runnable_document(flow: Flow) -> dict[str, Any]:
    doc, problems = check(FlowDocument.model_validate(flow.document or {}))
    if problems:
        raise AppError(
            "flow.invalid",
            f"This flow can't run yet: {problems[0].message}.",
            status=422,
            title="Flow not ready",
            fix="Fix the blocks marked in red in the editor, then run it again.",
            problems=[p.model_dump() for p in problems],
        )
    return doc.model_dump()


async def create_run(
    session: AsyncSession,
    flow: Flow,
    asset_ids: list[uuid.UUID],
    *,
    kind: RunKind,
    dry_run: bool,
    source: dict[str, Any],
) -> tuple[FlowRun, Job]:
    """Rows for a new run, its items and its job. The caller commits and starts the workflow."""
    document = runnable_document(flow)
    await require_models(session, document)
    if len(asset_ids) > MAX_ITEMS:
        raise AppError(
            "flow.too_many_images",
            f"A run can take up to {MAX_ITEMS:,} images; this one has {len(asset_ids):,}.",
            status=422,
            fix="Run the flow on a smaller folder instead.",
        )
    rows = await session.execute(select(Asset.id, Asset.original_name).where(Asset.id.in_(asset_ids)))
    names = {asset_id: name for asset_id, name in rows.tuples()}
    ordered = [a for a in dict.fromkeys(asset_ids) if a in names]
    if not ordered:
        raise AppError(
            "flow.no_images",
            "There are no images to run the flow on.",
            status=422,
            fix="Choose some images first.",
        )
    now = utcnow()
    run = FlowRun(
        flow_id=flow.id,
        flow_name=flow.name,
        kind=kind,
        dry_run=dry_run,
        document=document,
        source=source,
        state=JobState.queued,
        total=len(ordered),
        output_dir=run_folder(flow.name, now, dry_run),
    )
    session.add(run)
    await session.flush()
    session.add_all(
        FlowRunItem(run_id=run.id, position=i, asset_id=a, name=names[a], state=ItemState.pending)
        for i, a in enumerate(ordered)
    )
    count = len(ordered)
    label = "Dry run of" if dry_run else "Run"
    job = await create_job(
        session,
        kind="flow.run",
        title=f"{label} {flow.name} on {count} image{'s' if count != 1 else ''}",
        params={"flow_id": str(flow.id), "run_id": str(run.id), "dry_run": dry_run},
    )
    run.job_id = job.id
    await publish_run(session, run)
    return run, job


def workflow_args(run: FlowRun) -> list[Any]:
    return [str(run.id), 0, get_settings().flow_concurrency]


async def start_run(client: Client, run: FlowRun, job: Job) -> None:
    from siqe.workflows.flows import FlowRunWorkflow

    await client.start_workflow(
        FlowRunWorkflow.run,
        args=workflow_args(run),
        id=job.workflow_id or f"job-{job.id}",
        task_queue=CPU_TASK_QUEUE,
        execution_timeout=RUN_TIMEOUT,
    )
