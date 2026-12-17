"""Watched-folder scanner that launches automatic Flow runs for newly settled images."""

import asyncio
import time
import uuid
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from siqe.assets.ingest import add_file
from siqe.core.config import Settings
from siqe.core.logging import get_logger
from siqe.db.models import Flow, RunKind
from siqe.db.session import get_sessionmaker
from siqe.flows.start import MAX_ITEMS, create_run
from siqe.forge.datasets import collect_folder_images
from siqe.jobs.scheduler import JobScheduler
from siqe.storage.store import get_store

log = get_logger(__name__)

WatchKey = tuple[str, str, int, int]  # (flow_id, resolved_path, size_bytes, mtime_ns)


def _resolve_watch_dir(import_dir: Path, watch_folder: str) -> Path | None:
    base = import_dir.resolve()
    if not base.is_dir():
        return None
    rel = watch_folder.replace("\\", "/").strip().strip("/")
    target = (base / rel).resolve() if rel else base
    if target != base and base not in target.parents:
        return None
    if not target.is_dir():
        return None
    return target


async def scan_watched_flows(
    settings: Settings,
    scheduler: JobScheduler,
    seen: set[WatchKey],
    *,
    sessionmaker: async_sessionmaker[AsyncSession] | None = None,
    now_wall: float | None = None,
) -> int:
    """Scan enabled watch-folder Flows and enqueue runs for newly settled images."""
    sm = sessionmaker or get_sessionmaker()
    now = time.time() if now_wall is None else now_wall
    settle = max(0.0, float(settings.import_settle_seconds))
    max_bytes = settings.max_upload_mb * 1024 * 1024
    store = get_store()

    async with sm() as session:
        flows = list(
            (
                await session.execute(
                    select(Flow).where(Flow.watch_enabled.is_(True), Flow.watch_folder.is_not(None))
                )
            ).scalars()
        )

    runs_started = 0
    for flow in flows:
        if flow.watch_folder is None:
            continue
        watch_dir = _resolve_watch_dir(settings.import_dir, flow.watch_folder)
        if watch_dir is None:
            continue
        collected = await asyncio.to_thread(collect_folder_images, watch_dir, MAX_ITEMS)
        candidates: list[tuple[WatchKey, Path]] = []
        for _id, path in collected:
            try:
                st = path.stat()
            except OSError:
                continue
            if now - st.st_mtime < settle:
                continue
            key: WatchKey = (str(flow.id), str(path.resolve()), st.st_size, st.st_mtime_ns)
            if key not in seen:
                candidates.append((key, path))
        if not candidates:
            continue

        try:
            async with sm() as session:
                live_flow = await session.get(Flow, flow.id)
                if live_flow is None or not live_flow.watch_enabled:
                    continue
                asset_ids: list[uuid.UUID] = []
                accepted_keys: list[WatchKey] = []
                for key, img_path in candidates:
                    try:
                        staged = await asyncio.to_thread(store.stage_file, img_path, max_bytes)
                        added = await add_file(
                            session,
                            staged,
                            img_path.name,
                            source={
                                "kind": "watch_folder",
                                "folder": flow.watch_folder,
                                "path": str(img_path),
                            },
                            prepare_previews=False,
                        )
                        asset_ids.append(added.asset.id)
                        accepted_keys.append(key)
                    except Exception as exc:
                        log.warning(
                            "flow.watch_file_skipped",
                            flow_id=str(flow.id),
                            path=str(img_path),
                            error=str(exc),
                        )
                if not asset_ids:
                    await session.rollback()
                    continue
                await create_run(
                    session,
                    live_flow,
                    asset_ids,
                    kind=RunKind.watch,
                    dry_run=False,
                    source={"kind": "watch_folder", "folder": flow.watch_folder},
                )
                scheduler.schedule_wake(session)
                await session.commit()
                seen.update(accepted_keys)
                runs_started += 1
        except Exception as exc:
            log.warning("flow.watch_scan_failed", flow_id=str(flow.id), error=str(exc))

    return runs_started


async def watch_loop(settings: Settings, scheduler: JobScheduler) -> None:
    """Continuously poll enabled watch-folder Flows until cancelled."""
    seen: set[WatchKey] = set()
    while True:
        interval = max(2, int(getattr(settings, "watch_poll_seconds", 10)))
        await asyncio.sleep(interval)
        try:
            await scan_watched_flows(settings, scheduler, seen)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            log.warning("flow.watch_loop_error", error=str(exc))
