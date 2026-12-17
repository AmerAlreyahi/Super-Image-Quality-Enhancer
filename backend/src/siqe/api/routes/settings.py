"""Application runtime and persisted settings."""

from fastapi import APIRouter

from siqe.api.deps import GpuDep, SessionDep, SettingsDep
from siqe.api.schemas import SettingsOut, SettingsPatchIn
from siqe.auth.keys import require_scope
from siqe.core.app_settings import read_settings_view, update_settings

router = APIRouter(prefix="/settings", tags=["settings"])


@router.get(
    "",
    response_model=SettingsOut,
    dependencies=[require_scope("admin")],
    summary="Configurable runtime and engine settings",
)
async def get_app_settings(session: SessionDep, settings: SettingsDep) -> SettingsOut:
    return SettingsOut.model_validate(await read_settings_view(session, settings))


@router.patch(
    "",
    response_model=SettingsOut,
    dependencies=[require_scope("admin")],
    summary="Update configurable runtime and engine settings",
)
async def patch_app_settings(
    body: SettingsPatchIn,
    session: SessionDep,
    settings: SettingsDep,
    gpu: GpuDep,
) -> SettingsOut:
    result = await update_settings(session, settings, body.values, gpu=gpu)
    await session.commit()
    return SettingsOut.model_validate(result)
