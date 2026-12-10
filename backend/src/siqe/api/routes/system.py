import asyncio
import importlib.util
import os
from datetime import timedelta

from fastapi import APIRouter
from sqlalchemy import select, text

from siqe.api.deps import EventsDep, GpuDep, SchedulerDep, SessionDep, SettingsDep
from siqe.api.schemas import ServicesOut, SystemOut, WorkerOut
from siqe.db.base import utcnow
from siqe.db.models import WorkerHeartbeat
from siqe.system.resources import gpu_devices, snapshot

router = APIRouter(prefix="/system", tags=["system"])


@router.get("", response_model=SystemOut, summary="Version, services, workers and hardware")
async def system_status(
    session: SessionDep,
    settings: SettingsDep,
    scheduler: SchedulerDep,
    gpu: GpuDep,
    events: EventsDep,
) -> SystemOut:
    await session.execute(text("SELECT 1"))
    snap = await asyncio.to_thread(snapshot, settings.data_dir)
    gpus = await asyncio.to_thread(gpu_devices)
    now = utcnow()
    rows = list((await session.execute(select(WorkerHeartbeat).order_by(WorkerHeartbeat.kind))).scalars())
    cutoff = now - timedelta(seconds=settings.worker_heartbeat_seconds * 3)
    workers = [
        WorkerOut(
            id=w.id,
            kind=w.kind,
            hostname=w.hostname,
            version=w.version,
            online=w.last_seen >= cutoff,
            last_seen=w.last_seen,
            started_at=w.started_at,
            info=w.info,
        )
        for w in rows
    ]
    workers = [w for w in workers if w.online or now - w.last_seen < timedelta(days=1)]

    if not workers:
        host = os.uname().nodename
        workers = [
            WorkerOut(
                id=f"cpu@{host}",
                kind="cpu",
                hostname=host,
                version=settings.version,
                online=scheduler.is_running,
                last_seen=now,
                started_at=now,
                info=snap,
            ),
            WorkerOut(
                id=f"gpu@{host}",
                kind="gpu",
                hostname=host,
                version=settings.version,
                online=scheduler.is_running,
                last_seen=now,
                started_at=now,
                info={
                    "torch": {
                        "installed": importlib.util.find_spec("torch") is not None,
                        "cuda": bool(gpus),
                    },
                    "gpus": gpus,
                    "subprocess_running": gpu.is_running,
                },
            ),
        ]

    return SystemOut(
        version=settings.version,
        environment=settings.environment,
        legacy_workspaces=settings.legacy_workspaces == "on",
        services=ServicesOut(database=True, temporal=scheduler.is_running, events=events.connected),
        api=snap,
        workers=workers,
    )
