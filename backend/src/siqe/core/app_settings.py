"""Runtime & persisted application settings backed by ``app_settings`` rows."""

from dataclasses import dataclass
from typing import Any, Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from siqe.core.config import Settings
from siqe.core.errors import AppError
from siqe.db.base import utcnow
from siqe.db.models import AppSetting

SettingKind = Literal["integer", "number", "boolean"]
SettingSection = Literal["engine", "limits", "flows"]
SETTING_KEY_PREFIX = "setting."


@dataclass(frozen=True)
class SettingSpec:
    key: str
    label: str
    description: str
    section: SettingSection
    kind: SettingKind
    default: int | float | bool
    min: float | None = None
    max: float | None = None
    unit: str | None = None
    needs_restart: bool = False


SETTINGS_SPECS: tuple[SettingSpec, ...] = (
    SettingSpec(
        key="gpu_idle_exit_minutes",
        label="GPU idle timeout",
        description="Minutes of inactivity before the GPU worker subprocess exits to free VRAM.",
        section="engine",
        kind="number",
        default=10.0,
        min=0.5,
        max=1440.0,
        unit="min",
        needs_restart=False,
    ),
    SettingSpec(
        key="warm_model_pool_size",
        label="Warm model pool size",
        description="Maximum number of PyTorch models kept warm in GPU memory.",
        section="engine",
        kind="integer",
        default=2,
        min=1,
        max=8,
        needs_restart=True,
    ),
    SettingSpec(
        key="gpu_vram_reserve_mb",
        label="VRAM reserve",
        description="Memory kept free for the GPU driver and allocator fragmentation.",
        section="engine",
        kind="integer",
        default=1536,
        min=256,
        max=16384,
        unit="MB",
        needs_restart=False,
    ),
    SettingSpec(
        key="cpu_concurrency",
        label="CPU worker concurrency",
        description="Concurrent CPU jobs (0 uses one per core).",
        section="engine",
        kind="integer",
        default=0,
        min=0,
        max=64,
        needs_restart=True,
    ),
    SettingSpec(
        key="ort_tensorrt",
        label="ONNX TensorRT execution",
        description="Use TensorRT execution provider when available on CUDA.",
        section="engine",
        kind="boolean",
        default=False,
        needs_restart=True,
    ),
    SettingSpec(
        key="torch_compile",
        label="PyTorch compile optimization",
        description="Opt in to torch.compile for supported PyTorch architectures on CUDA.",
        section="engine",
        kind="boolean",
        default=False,
        needs_restart=True,
    ),
    SettingSpec(
        key="max_input_megapixels",
        label="Max input size",
        description="Decompression-bomb guard for uploaded input images.",
        section="limits",
        kind="integer",
        default=250,
        min=10,
        max=2000,
        unit="MP",
        needs_restart=False,
    ),
    SettingSpec(
        key="max_output_megapixels",
        label="Max output size",
        description="Largest AI result allowed before refusing or tiling down.",
        section="limits",
        kind="integer",
        default=1000,
        min=10,
        max=4000,
        unit="MP",
        needs_restart=False,
    ),
    SettingSpec(
        key="output_retention_days",
        label="Integration output retention",
        description="Days before expired /api/v1 job outputs are cleaned up.",
        section="limits",
        kind="integer",
        default=7,
        min=1,
        max=365,
        unit="days",
        needs_restart=False,
    ),
    SettingSpec(
        key="flow_concurrency",
        label="Flow concurrency",
        description="How many images a Flow run processes in parallel.",
        section="flows",
        kind="integer",
        default=4,
        min=1,
        max=32,
        needs_restart=False,
    ),
    SettingSpec(
        key="watch_poll_seconds",
        label="Watch folder interval",
        description="Seconds between scans of enabled Flow watch folders.",
        section="flows",
        kind="integer",
        default=10,
        min=2,
        max=300,
        unit="s",
        needs_restart=False,
    ),
)

SPECS_BY_KEY: dict[str, SettingSpec] = {s.key: s for s in SETTINGS_SPECS}


def validate_setting_value(spec: SettingSpec, raw: Any) -> int | float | bool:
    """Validate and coerce a single setting value against its SettingSpec."""
    if spec.kind == "boolean":
        if not isinstance(raw, bool):
            raise AppError(
                "settings.invalid",
                f"{spec.label} must be true or false.",
                status=422,
                title="Invalid setting",
                fix="Choose yes or no.",
            )
        return raw

    if isinstance(raw, bool) or not isinstance(raw, int | float):
        raise AppError(
            "settings.invalid",
            f"{spec.label} must be a number.",
            status=422,
            title="Invalid setting",
            fix="Enter a valid numeric value within the allowed range.",
        )

    if spec.kind == "integer":
        if isinstance(raw, float) and not raw.is_integer():
            raise AppError(
                "settings.invalid",
                f"{spec.label} must be a whole number.",
                status=422,
                title="Invalid setting",
                fix="Remove any decimal places.",
            )
        num: int | float = int(raw)
    else:
        num = float(raw)

    if spec.min is not None and num < spec.min:
        raise AppError(
            "settings.invalid",
            f"{spec.label} must be at least {spec.min:g}.",
            status=422,
            title="Invalid setting",
            fix=f"Use a value between {spec.min:g} and {spec.max:g}." if spec.max is not None else None,
        )
    if spec.max is not None and num > spec.max:
        raise AppError(
            "settings.invalid",
            f"{spec.label} must be at most {spec.max:g}.",
            status=422,
            title="Invalid setting",
            fix=f"Use a value between {spec.min:g} and {spec.max:g}." if spec.min is not None else None,
        )
    return num


def _runtime_value(settings: Settings, spec: SettingSpec) -> int | float | bool:
    return getattr(settings, spec.key, spec.default)


async def load_persisted_values(session: AsyncSession) -> dict[str, int | float | bool]:
    """Read stored overrides from ``app_settings``."""
    keys = [f"{SETTING_KEY_PREFIX}{s.key}" for s in SETTINGS_SPECS]
    rows = (await session.execute(select(AppSetting).where(AppSetting.key.in_(keys)))).scalars()
    out: dict[str, int | float | bool] = {}
    for row in rows:
        name = row.key.removeprefix(SETTING_KEY_PREFIX)
        spec = SPECS_BY_KEY.get(name)
        if spec is None or not isinstance(row.value, dict) or "value" not in row.value:
            continue
        out[name] = validate_setting_value(spec, row.value["value"])
    return out


async def apply_persisted_settings(session: AsyncSession, settings: Settings, gpu: Any = None) -> None:
    """Apply persisted ``app_settings`` values onto runtime Settings during startup."""
    persisted = await load_persisted_values(session)
    for key, val in persisted.items():
        if hasattr(settings, key):
            setattr(settings, key, val)
        if key == "gpu_idle_exit_minutes" and gpu is not None:
            gpu.set_idle_exit_minutes(float(val))


async def read_settings_view(session: AsyncSession, settings: Settings) -> dict[str, Any]:
    """Return all configurable settings with effective values and restart flags."""
    persisted = await load_persisted_values(session)
    items: list[dict[str, Any]] = []
    any_restart = False
    for spec in SETTINGS_SPECS:
        runtime_val = _runtime_value(settings, spec)
        stored_val = persisted.get(spec.key, runtime_val)
        pending_restart = bool(spec.needs_restart and stored_val != runtime_val)
        if pending_restart:
            any_restart = True
        items.append(
            {
                "key": spec.key,
                "label": spec.label,
                "description": spec.description,
                "section": spec.section,
                "kind": spec.kind,
                "value": stored_val,
                "default": spec.default,
                "min": spec.min,
                "max": spec.max,
                "unit": spec.unit,
                "needs_restart": spec.needs_restart,
                "pending_restart": pending_restart,
            }
        )
    return {"items": items, "pending_restart": any_restart}


async def update_settings(
    session: AsyncSession,
    settings: Settings,
    updates: dict[str, Any],
    *,
    gpu: Any = None,
) -> dict[str, Any]:
    """Validate, persist, and (where live-safe) apply setting updates."""
    if not updates:
        return await read_settings_view(session, settings)

    unknown = sorted(set(updates) - set(SPECS_BY_KEY))
    if unknown:
        raise AppError(
            "settings.invalid",
            f"Unknown setting key(s): {', '.join(unknown)}.",
            status=422,
            title="Unknown setting",
            fix="Only documented settings from GET /api/settings can be updated.",
        )

    validated: dict[str, int | float | bool] = {}
    for key, raw_val in updates.items():
        validated[key] = validate_setting_value(SPECS_BY_KEY[key], raw_val)

    db_keys = [f"{SETTING_KEY_PREFIX}{k}" for k in validated]
    existing = {
        row.key: row
        for row in (await session.execute(select(AppSetting).where(AppSetting.key.in_(db_keys)))).scalars()
    }
    now = utcnow()
    for key, val in validated.items():
        db_key = f"{SETTING_KEY_PREFIX}{key}"
        row = existing.get(db_key)
        if row is None:
            session.add(AppSetting(key=db_key, value={"value": val}, updated_at=now))
        else:
            row.value = {"value": val}
            row.updated_at = now
        spec = SPECS_BY_KEY[key]
        if not spec.needs_restart:
            if hasattr(settings, key):
                setattr(settings, key, val)
            if key == "gpu_idle_exit_minutes" and gpu is not None:
                gpu.set_idle_exit_minutes(float(val))
    await session.flush()
    return await read_settings_view(session, settings)
