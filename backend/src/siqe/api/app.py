import asyncio
import contextlib
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

from siqe.api.routes import (
    access,
    ai,
    assets,
    events,
    flows,
    forge,
    health,
    jobs,
    models,
    system,
    updates,
)
from siqe.api.routes import (
    settings as settings_route,
)
from siqe.api.v1.router import router as v1_router
from siqe.auth.middleware import ApiKeyAuth
from siqe.core.app_settings import apply_persisted_settings
from siqe.core.config import Settings, get_settings
from siqe.core.errors import register_error_handlers
from siqe.core.logging import configure_logging, get_logger
from siqe.db.session import dispose_engine, get_engine, get_sessionmaker, init_sqlite_schema, is_sqlite_url
from siqe.events.bus import EventHub
from siqe.flows.watcher import watch_loop
from siqe.jobs.handlers import register_all_handlers
from siqe.jobs.scheduler import JobScheduler
from siqe.jobs.service import cleanup_expired_v1, cleanup_orphaned_dataset_zips
from siqe.library import embedder
from siqe.storage.store import get_store
from siqe.workers.gpu_proc import GpuWorkerClient

log = get_logger(__name__)
_HOUSEKEEPING_INTERVAL_SECONDS = 6 * 3600

_CSP = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob:; "
    "font-src 'self'; "
    "connect-src 'self'; "
    "frame-ancestors 'none'; "
    "base-uri 'self'; "
    "form-action 'self'"
)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Apply baseline security headers across API responses and strict CSP on the SPA."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        if not request.url.path.startswith("/api/"):
            response.headers.setdefault("X-Frame-Options", "DENY")
            response.headers.setdefault("Content-Security-Policy", _CSP)
        return response


async def _run_housekeeping(settings: Settings) -> None:
    try:
        removed = await asyncio.to_thread(get_store().clean_tmp)
        if removed:
            log.info("server.tmp_cleaned", removed=removed)
    except Exception as exc:
        log.warning("server.tmp_cleanup_failed", error=str(exc))

    try:
        async with get_sessionmaker()() as session:
            cleaned = await cleanup_expired_v1(session, settings.data_dir, settings.output_retention_days)
            zips_removed = await cleanup_orphaned_dataset_zips(session, settings.data_dir)
        if (
            cleaned["idempotency_deleted"]
            or cleaned["inputs_removed"]
            or cleaned["outputs_removed"]
            or zips_removed
        ):
            log.info("server.housekeeping_cleaned", **cleaned, zips_removed=zips_removed)
    except Exception as exc:
        log.warning("server.v1_cleanup_failed", error=str(exc))


async def _housekeeping_loop(settings: Settings) -> None:
    while True:
        await asyncio.sleep(_HOUSEKEEPING_INTERVAL_SECONDS)
        await _run_housekeeping(settings)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = app.state.settings
    for sub in ("media", "models", "checkpoints", "tmp"):
        (settings.data_dir / sub).mkdir(parents=True, exist_ok=True)
    if is_sqlite_url(settings.resolved_database_url):
        await init_sqlite_schema(get_engine())
    gpu: GpuWorkerClient = app.state.gpu
    async with get_sessionmaker()() as session:
        await apply_persisted_settings(session, settings, gpu=gpu)
    await _run_housekeeping(settings)

    hub: EventHub = app.state.events
    scheduler: JobScheduler = app.state.scheduler
    await hub.start()
    await scheduler.start()
    warm = asyncio.create_task(_warm_search())
    housekeeping = asyncio.create_task(_housekeeping_loop(settings))
    watcher = asyncio.create_task(watch_loop(settings, scheduler))
    log.info("api.started", version=settings.version, environment=settings.environment)
    try:
        yield
    finally:
        warm.cancel()
        housekeeping.cancel()
        watcher.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await warm
        with contextlib.suppress(asyncio.CancelledError):
            await housekeeping
        with contextlib.suppress(asyncio.CancelledError):
            await watcher
        await scheduler.stop()
        await gpu.close()
        await hub.stop()
        await dispose_engine()


async def _warm_search() -> None:
    """Load the search model's text half in the background, so the first search is quick."""
    try:
        if embedder.installed():
            await asyncio.to_thread(embedder.query_vector, "a photo")
            log.info("library.search_ready")
    except Exception as exc:
        log.warning("library.search_warmup_failed", error=str(exc))


def _mount_spa(app: FastAPI, static_dir: Path | None) -> None:
    if static_dir is None:
        return
    root = static_dir.resolve()
    index_file = root / "index.html"
    if not index_file.is_file():
        return

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa_fallback(full_path: str) -> Response:
        if full_path == "api" or full_path.startswith("api/"):
            from siqe.core.errors import NotFoundError

            raise NotFoundError("request.not_found", f"No endpoint at /{full_path}.")
        candidate = (root / full_path).resolve() if full_path else index_file
        if full_path and root in candidate.parents and candidate.is_file():
            headers = (
                {"Cache-Control": "public, max-age=31536000, immutable"}
                if full_path.startswith("assets/")
                else {"Cache-Control": "no-cache"}
            )
            return FileResponse(candidate, headers=headers)
        return FileResponse(index_file, media_type="text/html", headers={"Cache-Control": "no-cache"})


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings)
    app = FastAPI(
        title="SIQE Studio API",
        version=settings.version,
        description="Enhance, edit, organise and automate images, and train the models that do it.",
        openapi_url="/api/openapi.json",
        docs_url="/api/docs",
        redoc_url=None,
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.events = EventHub(in_process=True)
    app.state.gpu = GpuWorkerClient(idle_exit_seconds=settings.gpu_idle_exit_minutes * 60.0)
    app.state.scheduler = JobScheduler(
        cpu_concurrency=settings.cpu_concurrency or None,
        gpu_concurrency=1,
    )
    register_all_handlers(app.state.scheduler, app.state.gpu)
    register_error_handlers(app)

    api = APIRouter(prefix="/api")
    for module in (
        health,
        access,
        system,
        settings_route,
        jobs,
        assets,
        flows,
        forge,
        models,
        ai,
        updates,
        events,
    ):
        api.include_router(module.router)
    api.include_router(v1_router)
    app.include_router(api)
    _mount_spa(app, settings.static_dir)
    app.add_middleware(ApiKeyAuth, enabled=settings.api_auth == "keys")
    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"],
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "Idempotency-Key",
            "X-API-Key",
            "Last-Event-ID",
            "If-None-Match",
        ],
        expose_headers=["ETag"],
    )
    return app
