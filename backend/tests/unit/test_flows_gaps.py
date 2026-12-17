import os
import time
import uuid
from pathlib import Path

import pytest
import pyvips
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from siqe.activities.flows import StepCall, _model, _rect_mask_dict
from siqe.ai.inpaint import Mask
from siqe.core.config import Settings, get_settings
from siqe.db.models import Flow, FlowRun, RunKind
from siqe.db.session import create_engine_for_url, init_sqlite_schema, set_session_engine
from siqe.flows.catalog import NODES_BY_TYPE, catalog
from siqe.flows.document import FlowDocument, check
from siqe.flows.watcher import WatchKey, scan_watched_flows
from siqe.jobs.scheduler import JobScheduler


def test_erase_and_onnx_nodes_in_catalog_and_validation() -> None:
    types = {n["type"]: n for n in catalog(include_library=False)}
    assert "erase" in types
    assert "onnx" in types
    assert "erase" in NODES_BY_TYPE
    assert "onnx" in NODES_BY_TYPE

    doc = FlowDocument.model_validate(
        {
            "version": 1,
            "nodes": [
                {"id": "in", "type": "input", "params": {}},
                {
                    "id": "e1",
                    "type": "erase",
                    "params": {"model": "lama-inpaint", "x": 10, "y": 20, "width": 30, "height": 25},
                },
                {"id": "o1", "type": "onnx", "params": {}},
                {"id": "out", "type": "export", "params": {}},
            ],
            "edges": [
                {"source": "in", "target": "e1"},
                {"source": "e1", "target": "o1"},
                {"source": "o1", "target": "out"},
            ],
        }
    )
    _, problems = check(doc)
    # o1 has empty model by default until user picks one
    assert any(p.node == "o1" and "Choose model" in p.message for p in problems)
    assert not any(p.node == "e1" for p in problems)

    doc_valid = doc.model_copy(
        update={
            "nodes": [
                n.model_copy(update={"params": {"model": "user-custom"}}) if n.id == "o1" else n
                for n in doc.nodes
            ]
        }
    )
    _, problems_valid = check(doc_valid)
    assert problems_valid == []


@pytest.mark.parametrize(
    ("params", "w", "h"),
    [
        ({"x": 0, "y": 0, "width": 100, "height": 100}, 800, 600),
        ({"x": 45, "y": 40, "width": 10, "height": 15}, 1920, 1080),
        ({"x": 98, "y": 98, "width": 1, "height": 1}, 640, 960),
    ],
)
def test_rect_mask_dict_produces_valid_inpaint_mask(params: dict[str, int], w: int, h: int) -> None:
    raw = _rect_mask_dict(params, w, h)
    mask = Mask.model_validate(raw)
    assert 1 <= len(mask.strokes) <= 400


async def test_onnx_block_rejects_non_onnx_arch(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SIQE_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("SIQE_DATABASE_URL", "")
    get_settings.cache_clear()
    db_url = f"sqlite+aiosqlite:///{tmp_path / 'data' / 'siqe.db'}"
    engine = create_engine_for_url(db_url)
    await init_sqlite_schema(engine)
    set_session_engine(engine)
    try:
        # realsrgan-x4plus is spandrel (not arch=='onnx'), so onnx block rejects it cleanly
        call = StepCall(
            run_id="r1",
            item_id="i1",
            node_id="n1",
            node_type="onnx",
            params={"model": "realesrgan-x4plus"},
            label="Your own ONNX",
            src=None,
            width=64,
            height=64,
            key="s0",
            dry_run=False,
        )
        with pytest.raises(Exception, match="not an ONNX tiled model"):
            await _model(call)
    finally:
        await engine.dispose()
        get_settings.cache_clear()


async def test_watch_folder_scanner_respects_settle_time_and_deduplicates(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data_dir = tmp_path / "data"
    import_dir = tmp_path / "import"
    watched = import_dir / "inbox"
    watched.mkdir(parents=True)
    data_dir.mkdir(parents=True)

    monkeypatch.setenv("SIQE_DATA_DIR", str(data_dir))
    monkeypatch.setenv("SIQE_IMPORT_DIR", str(import_dir))
    monkeypatch.setenv("SIQE_IMPORT_SETTLE_SECONDS", "15")
    monkeypatch.setenv("SIQE_DATABASE_URL", "")
    get_settings.cache_clear()
    settings: Settings = get_settings()

    db_url = f"sqlite+aiosqlite:///{data_dir / 'siqe.db'}"
    engine = create_engine_for_url(db_url)
    await init_sqlite_schema(engine)
    set_session_engine(engine)
    sm = async_sessionmaker(engine, expire_on_commit=False)
    scheduler = JobScheduler(sm)

    img_path = watched / "sample.png"
    pyvips.Image.black(64, 64, bands=3).write_to_file(str(img_path))

    try:
        async with sm() as session:
            flow = Flow(
                id=uuid.uuid4(),
                name="Auto Watch",
                watch_folder="inbox",
                watch_enabled=True,
                document={
                    "version": 1,
                    "nodes": [
                        {"id": "in", "type": "input", "params": {}},
                        {"id": "rot", "type": "rotate", "params": {"angle": "90", "flip": "none"}},
                        {"id": "exp", "type": "export", "params": {"format": "png"}},
                    ],
                    "edges": [
                        {"source": "in", "target": "rot"},
                        {"source": "rot", "target": "exp"},
                    ],
                },
            )
            session.add(flow)
            await session.commit()

        seen: set[WatchKey] = set()
        now = time.time()
        os.utime(img_path, (now, now))

        # File modified 0s ago is still settling (< 15s) -> skipped
        started_early = await scan_watched_flows(
            settings, scheduler, seen, sessionmaker=sm, now_wall=now + 2.0
        )
        assert started_early == 0

        # Once settled (>= 15s), a RunKind.watch run is created
        started = await scan_watched_flows(settings, scheduler, seen, sessionmaker=sm, now_wall=now + 20.0)
        assert started == 1

        # Rescanning does not duplicate the run for the same unchanged file
        started_again = await scan_watched_flows(
            settings, scheduler, seen, sessionmaker=sm, now_wall=now + 40.0
        )
        assert started_again == 0

        async with sm() as session:
            runs = list((await session.execute(select(FlowRun))).scalars())
            assert len(runs) == 1
            assert runs[0].kind == RunKind.watch
            assert runs[0].total == 1
    finally:
        await engine.dispose()
        get_settings.cache_clear()
