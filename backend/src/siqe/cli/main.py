"""The ``siqe`` command. Container entrypoints are thin wrappers around these commands."""

import asyncio
import json
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import TYPE_CHECKING, Annotated, Any

import typer

from siqe.core.config import get_settings, validate_bind_auth
from siqe.core.logging import configure_logging, get_logger

if TYPE_CHECKING:
    from siqe.cli.client import Client

app = typer.Typer(help="SIQE Studio command-line tools.", no_args_is_help=True, add_completion=False)
keys_app = typer.Typer(
    help="Manage API keys (run where the app runs: `docker compose exec api siqe keys ...`)."
)
flows_app = typer.Typer(help="Flows in a running SIQE Studio.")
app.add_typer(keys_app, name="keys", no_args_is_help=True)
app.add_typer(flows_app, name="flows", no_args_is_help=True)
log = get_logger("siqe.cli")

UrlOption = Annotated[str, typer.Option(envvar="SIQE_URL", help="Address of SIQE Studio.", show_default=True)]
KeyOption = Annotated[
    str | None,
    typer.Option(envvar="SIQE_API_KEY", help="API key, when the app asks for one.", show_default=False),
]


@app.command()
def version() -> None:
    """Print the version."""
    typer.echo(get_settings().version)


@app.command()
def init() -> None:
    """Create data directories and initialise the database schema. Safe to run repeatedly."""
    from siqe.db.migrate import upgrade_to_head
    from siqe.db.session import dispose_engine, get_engine, init_sqlite_schema, is_sqlite_url

    settings = get_settings()
    configure_logging(settings)
    for sub in ("media", "models", "checkpoints", "tmp"):
        (settings.data_dir / sub).mkdir(parents=True, exist_ok=True)

    url = settings.resolved_database_url
    log.info("init.migrating", sqlite=is_sqlite_url(url))
    if is_sqlite_url(url):

        async def _init_sqlite() -> None:
            try:
                await init_sqlite_schema(get_engine())
            finally:
                await dispose_engine()

        asyncio.run(_init_sqlite())
    else:
        upgrade_to_head(url)
    log.info("init.done")


def _run_server(host: str, port: int, reload: bool) -> None:
    import uvicorn

    settings = get_settings()
    try:
        validate_bind_auth(settings)
    except RuntimeError as exc:
        _fail(str(exc), "Set SIQE_API_AUTH=keys or keep SIQE_BIND=127.0.0.1.")

    uvicorn.run(
        "siqe.api.app:create_app",
        factory=True,
        host=host,
        port=port,
        reload=reload,
        proxy_headers=True,
        forwarded_allow_ips="*",
        log_config=None,
    )


@app.command()
def serve(
    host: Annotated[str, typer.Option(help="Interface to bind.")] = "0.0.0.0",  # noqa: S104
    port: Annotated[int, typer.Option(help="Port to listen on.")] = 8080,
    reload: Annotated[bool, typer.Option(help="Reload on code changes (development).")] = False,
) -> None:
    """Run the all-in-one SIQE AI server (API + scheduler + SSE + web UI)."""
    _run_server(host, port, reload)


@app.command()
def api(
    host: Annotated[str, typer.Option(help="Interface to bind.")] = "0.0.0.0",  # noqa: S104
    port: Annotated[int, typer.Option(help="Port to listen on.")] = 8000,
    reload: Annotated[bool, typer.Option(help="Reload on code changes (development).")] = False,
) -> None:
    """Alias for ``siqe serve`` (runs the API and job scheduler in one process)."""
    _run_server(host, port, reload)


@app.command("migrate-db")
def migrate_db(
    source: Annotated[
        str,
        typer.Option("--from", help="Legacy PostgreSQL URL, e.g. postgresql://siqe:pw@host:5432/siqe."),
    ],
    target: Annotated[
        str | None,
        typer.Option("--to", help="Destination SQLAlchemy URL (defaults to current SIQE database)."),
    ] = None,
) -> None:
    """Copy Flows, Forge projects/runs, AI models, settings and API keys from PostgreSQL into SQLite."""
    from siqe.db.pg_to_sqlite import migrate_database

    settings = get_settings()
    configure_logging(settings)
    dest = target or settings.resolved_database_url
    counts = asyncio.run(migrate_database(source, dest))
    for table, count in counts.items():
        typer.echo(f"{table:<18} {count}")
    typer.echo("Migration complete.")


def openapi_v1_schema(schema: dict[str, Any]) -> dict[str, Any]:
    """Extract only /api/v1/ paths and referenced component schemas."""
    raw_paths = schema.get("paths") or {}
    paths: dict[str, Any] = {
        path: item for path, item in sorted(raw_paths.items()) if path.startswith("/api/v1/")
    }
    components = schema.get("components") or {}
    all_schemas: dict[str, Any] = dict(components.get("schemas") or {})
    referenced: set[str] = set()
    pending = [json.dumps(paths)]
    while pending:
        blob = pending.pop()
        for name in list(all_schemas):
            if f"#/components/schemas/{name}" in blob and name not in referenced:
                referenced.add(name)
                pending.append(json.dumps(all_schemas[name]))
    filtered_schemas = {k: all_schemas[k] for k in sorted(referenced)}
    return {
        "openapi": schema.get("openapi", "3.1.0"),
        "info": {"title": "SIQE AI Server API v1", "version": "1.0"},
        "paths": paths,
        "components": {"schemas": filtered_schemas},
    }


@app.command("openapi-v1")
def openapi_v1() -> None:
    """Print the /api/v1 OpenAPI schema as JSON."""
    from siqe.api.app import create_app

    typer.echo(json.dumps(openapi_v1_schema(create_app().openapi()), indent=2, sort_keys=True))


@app.command()
def openapi() -> None:
    """Print the OpenAPI schema as JSON."""
    from siqe.api.app import create_app

    typer.echo(json.dumps(create_app().openapi(), indent=2))


# --------------------------------------------------------------------------- API keys


@keys_app.command("create")
def keys_create(
    name: Annotated[str, typer.Argument(help="What the key is for, e.g. 'laptop'.")],
    scope: Annotated[
        str,
        typer.Option("--scope", help="Comma-separated scopes: run, embed, admin."),
    ] = "run,embed,admin",
) -> None:
    """Create a key and print it. It is shown only once."""
    from siqe.auth.keys import create_key, parse_scopes
    from siqe.db.session import dispose_engine, session_scope

    try:
        parsed_scopes = parse_scopes(scope)
    except ValueError as exc:
        _fail(str(exc), "Valid scopes are: run, embed, admin.")

    async def _create() -> str:
        try:
            async with session_scope() as session:
                _, secret = await create_key(session, name, scopes=parsed_scopes)
                await session.commit()
                return secret
        finally:
            await dispose_engine()

    secret = asyncio.run(_create())
    typer.echo(secret)
    typer.echo(f"Scopes: {', '.join(parsed_scopes)}", err=True)
    typer.echo("Keep this key somewhere safe: it won't be shown again.", err=True)


@keys_app.command("list")
def keys_list() -> None:
    """List keys (never the keys themselves)."""
    from sqlalchemy import select

    from siqe.db.models import ApiKey
    from siqe.db.session import dispose_engine, session_scope

    async def _list() -> list[ApiKey]:
        try:
            async with session_scope() as session:
                return list((await session.execute(select(ApiKey).order_by(ApiKey.created_at))).scalars())
        finally:
            await dispose_engine()

    for key in asyncio.run(_list()):
        state = "revoked" if key.revoked_at else "active"
        used = key.last_used_at.strftime("%Y-%m-%d %H:%M") if key.last_used_at else "never used"
        typer.echo(f"{key.prefix}…  {state:<8} {used:<16}  {key.name}")


@keys_app.command("revoke")
def keys_revoke(
    prefix: Annotated[str, typer.Argument(help="The start of the key, as `siqe keys list` shows it.")],
) -> None:
    """Revoke a key; anything using it stops working within a minute."""
    from sqlalchemy import select

    from siqe.db.base import utcnow
    from siqe.db.models import ApiKey
    from siqe.db.session import dispose_engine, session_scope

    async def _revoke() -> int:
        try:
            async with session_scope() as session:
                keys = list(
                    (
                        await session.execute(
                            select(ApiKey).where(
                                ApiKey.prefix.startswith(prefix), ApiKey.revoked_at.is_(None)
                            )
                        )
                    ).scalars()
                )
                if len(keys) == 1:
                    keys[0].revoked_at = utcnow()
                    await session.commit()
                return len(keys)
        finally:
            await dispose_engine()

    count = asyncio.run(_revoke())
    if count != 1:
        _fail(
            "No active key starts with that." if count == 0 else "More than one key starts with that.",
            "Use more of the key's start, as `siqe keys list` shows it.",
        )
    typer.echo("Revoked.")


# ----------------------------------------------------------- talking to a running app


def _fail(message: str, fix: str | None = None, code: int = 1) -> None:
    typer.secho(message, fg=typer.colors.RED, err=True)
    if fix:
        typer.echo(fix, err=True)
    raise typer.Exit(code)


@contextmanager
def _client(url: str, key: str | None) -> Iterator["Client"]:
    from siqe.cli.client import Client, ClientError

    client = Client(url, key)
    try:
        yield client
    except ClientError as exc:
        _fail(exc.message, exc.fix)
    finally:
        client.close()


@flows_app.command("list")
def flows_list(url: UrlOption = "http://localhost:8080", key: KeyOption = None) -> None:
    """List flows: name, whether it can run, and its id."""
    with _client(url, key) as client:
        for flow in client.flows():
            ready = "ready" if not flow["problems"] else "needs fixing"
            watch = f"  watches '{flow['watch_folder'] or '/'}'" if flow["watch_enabled"] else ""
            typer.echo(f"{flow['name']:<32} {ready:<13} {flow['id']}{watch}")


@app.command()
def upload(
    paths: Annotated[list[Path], typer.Argument(help="Images, or folders of images.")],
    url: UrlOption = "http://localhost:8080",
    key: KeyOption = None,
) -> None:
    """Add images to the Library."""
    from siqe.cli.client import image_files

    with _client(url, key) as client:
        files = image_files(paths)
        if not files:
            _fail("No images found there.")

        def _shown(path: Path, body: dict[str, object]) -> None:
            typer.echo(f"{'already there' if body['duplicate'] else 'added':<14} {path}")

        client.upload(files, _shown)


@app.command()
def run(
    flow: Annotated[str, typer.Argument(help="A flow's name or id, or a .flow.json file.")],
    paths: Annotated[
        list[Path] | None, typer.Argument(help="Images or folders to upload and run on.")
    ] = None,
    album: Annotated[str | None, typer.Option(help="Run on an album (name or id) instead of files.")] = None,
    all_images: Annotated[bool, typer.Option("--all", help="Run on every image in the Library.")] = False,
    dry_run: Annotated[
        bool, typer.Option("--dry-run", help="Try it on 10 images without changing the Library.")
    ] = False,
    limit: Annotated[int | None, typer.Option(help="Use at most this many images.")] = None,
    wait: Annotated[bool, typer.Option(help="Wait for the run to finish and show what happened.")] = True,
    download: Annotated[Path | None, typer.Option(help="Save the exported files to this folder.")] = None,
    url: UrlOption = "http://localhost:8080",
    key: KeyOption = None,
) -> None:
    """Run a flow on images: files you name (uploaded first), an album, or the whole Library."""
    from siqe.cli.client import image_files

    chosen = sum(bool(x) for x in (paths, album, all_images))
    if chosen != 1:
        _fail("Choose what to run on: some files, --album NAME, or --all.")
    with _client(url, key) as client:
        target = client.resolve_flow(flow)
        source: dict[str, object]
        if paths:
            files = image_files(paths)
            if not files:
                _fail("No images found there.")
            typer.echo(f"Uploading {len(files)} image{'s' if len(files) != 1 else ''}…", err=True)
            ids = client.upload(files)
            ready, failed = client.wait_ready(ids)
            if failed:
                typer.secho(
                    f"{len(failed)} file(s) couldn't be read and are left out.",
                    fg=typer.colors.YELLOW,
                    err=True,
                )
            source = {"kind": "assets", "asset_ids": list(dict.fromkeys(ready))}
        elif album:
            source = {"kind": "album", "album_id": client.resolve_album(album)}
        else:
            source = {"kind": "all"}
        started = client.start_run(target["id"], source, dry_run=dry_run, limit=limit)
        typer.echo(
            f"Started {'a dry run of ' if dry_run else ''}{target['name']} on {started['total']} image(s).",
            err=True,
        )
        if not wait:
            typer.echo(started["id"])
            return
        last = ""
        result = None
        for result in client.follow(started["id"]):
            r = result.run
            line = f"{r['done'] + r['failed'] + r['skipped']}/{r['total']} finished"
            if r["failed"]:
                line += f", {r['failed']} failed"
            if line != last:
                typer.echo(line, err=True)
                last = line
        assert result is not None
        for item in result.items:
            if item["state"] == "failed" and item.get("error"):
                typer.secho(
                    f"  {item['name']}: {item['error'].get('message')}", fg=typer.colors.RED, err=True
                )
        r = result.run
        typer.echo(
            f"{r['state'].capitalize()}: {r['done']} done, {r['skipped']} skipped, {r['failed']} failed."
        )
        if download and r["done"]:
            saved = client.download(started["id"], download)
            typer.echo(f"Saved {len(saved)} file(s) to {download}.")
        if r["state"] != "succeeded" or r["failed"]:
            raise typer.Exit(2)


@app.command()
def enhance(
    paths: Annotated[list[Path], typer.Argument(help="Images or folders of images to enhance.")],
    task: Annotated[
        str, typer.Option(help="v1 task: upscale, denoise, deblur, colorize, background, face_restore.")
    ] = "upscale",
    model: Annotated[str, typer.Option(help="Model id or 'auto'.")] = "auto",
    output_format: Annotated[
        str, typer.Option("--format", help="Output format: png, jpeg, webp, avif, tiff.")
    ] = "png",
    download: Annotated[Path, typer.Option(help="Directory to write enhanced images into.")] = Path("./out"),
    dry_run: Annotated[
        bool, typer.Option("--dry-run", help="Show the execution plan without running.")
    ] = False,
    url: UrlOption = "http://localhost:8080",
    key: KeyOption = None,
) -> None:
    """Enhance images using the /api/v1 API and save outputs locally."""
    from siqe.cli.client import image_files

    files = image_files(paths)
    if not files:
        _fail("No images found there.")
    with _client(url, key) as client:
        for path in files:
            input_id = client.v1_upload_input(path)
            job = client.v1_create_job(
                task=task, model=model, input_id=input_id, output_format=output_format, dry_run=dry_run
            )
            if dry_run:
                plan = job.get("plan") or {}
                typer.echo(
                    f"{path.name}: {plan.get('output_width')}x{plan.get('output_height')} "
                    f"on {plan.get('device')} ({plan.get('tiles')} tiles)"
                )
                continue
            finished = client.v1_wait_job(str(job["id"]))
            if finished["state"] != "succeeded":
                err = finished.get("error") or {}
                _fail(f"{path.name} failed: {err.get('message', finished['state'])}")
            for out in finished.get("outputs", []):
                ext = Path(str(out["name"])).suffix or f".{output_format}"
                target = download / f"{path.stem}_{task}{ext}"
                client.v1_download_output(str(job["id"]), str(out["name"]), target)
                typer.echo(f"Saved {target}")


if __name__ == "__main__":
    app()
