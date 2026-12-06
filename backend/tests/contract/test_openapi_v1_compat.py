"""Contract guard: committed backend/openapi-v1.json must stay in sync and backwards-compatible."""

import json
from pathlib import Path
from typing import Any

from siqe.api.app import create_app
from siqe.cli.main import openapi_v1_schema

OPENAPI_V1_PATH = Path(__file__).resolve().parents[2] / "openapi-v1.json"


def _check_additive(committed: dict[str, Any], live: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    old_paths = committed.get("paths", {})
    new_paths = live.get("paths", {})
    for path, methods in old_paths.items():
        if path not in new_paths:
            errors.append(f"Removed path: {path}")
            continue
        for method, spec in methods.items():
            if method not in new_paths[path]:
                errors.append(f"Removed operation: {method.upper()} {path}")
                continue
            old_resps = spec.get("responses", {})
            new_resps = new_paths[path][method].get("responses", {})
            for code in old_resps:
                if code not in new_resps:
                    errors.append(f"Removed response {code} on {method.upper()} {path}")

    old_schemas = committed.get("components", {}).get("schemas", {})
    new_schemas = live.get("components", {}).get("schemas", {})
    for name, schema in old_schemas.items():
        if name not in new_schemas:
            errors.append(f"Removed schema: {name}")
            continue
        old_props = schema.get("properties", {})
        new_props = new_schemas[name].get("properties", {})
        for prop in old_props:
            if prop not in new_props:
                errors.append(f"Removed property {name}.{prop}")
        old_req = set(schema.get("required", []))
        new_req = set(new_schemas[name].get("required", []))
        added_req = new_req - old_req
        if added_req:
            errors.append(f"Newly required field(s) on {name}: {sorted(added_req)}")
    return errors


def test_openapi_v1_matches_committed_snapshot() -> None:
    assert OPENAPI_V1_PATH.is_file(), (
        "Missing backend/openapi-v1.json; run `uv run siqe openapi-v1 > openapi-v1.json`"
    )
    committed = json.loads(OPENAPI_V1_PATH.read_text(encoding="utf-8"))
    live = openapi_v1_schema(create_app().openapi())
    breaking = _check_additive(committed, live)
    assert breaking == [], f"Breaking /api/v1 OpenAPI changes detected: {breaking}"
    assert live == committed, (
        "backend/openapi-v1.json is stale; run `uv run siqe openapi-v1 > openapi-v1.json`"
    )
