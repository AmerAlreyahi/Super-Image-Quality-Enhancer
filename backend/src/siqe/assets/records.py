"""Reading, serialising and updating asset rows (shared by API and activities)."""

import math
import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from siqe.core.config import get_settings
from siqe.core.errors import NotFoundError
from siqe.db.models import Asset
from siqe.events.bus import publish

ASSET_EVENT = "asset.updated"
ASSET_DELETED_EVENT = "asset.deleted"


def asset_to_dict(asset: Asset) -> dict[str, Any]:
    base = f"/api/assets/{asset.id}"
    ready = asset.status.value == "ready"
    return {
        "id": str(asset.id),
        "original_name": asset.original_name,
        "format": asset.format,
        "width": asset.width,
        "height": asset.height,
        "bit_depth": asset.bit_depth,
        "has_alpha": asset.has_alpha,
        "size_bytes": asset.size_bytes,
        "status": asset.status.value,
        "error": asset.error,
        "exif": asset.exif,
        "has_gps": asset.has_gps,
        "preview_width": asset.preview_width,
        "preview_height": asset.preview_height,
        "created_at": asset.created_at.isoformat() if asset.created_at else None,
        "thumb_url": f"{base}/thumb" if ready else None,
        "preview_url": f"{base}/preview" if ready else None,
        "dzi_url": f"{base}/dz/image.dzi" if ready else None,
        "original_url": f"{base}/original",
        "parent_id": str(asset.parent_id) if asset.parent_id else None,
        "derivation": asset.derivation,
        "gps": [asset.gps_lat, asset.gps_lon] if asset.gps_lat is not None else None,
        "source": asset.source,
    }


def megapixel_limit(asset: Asset) -> int | None:
    """Admission limit for this asset's file. AI results may legitimately exceed the upload limit."""
    if asset.parent_id is None:
        return None
    return max(get_settings().max_input_megapixels, math.ceil(asset.width * asset.height / 1e6) + 1)


async def get_asset(session: AsyncSession, asset_id: uuid.UUID, *, for_update: bool = False) -> Asset:
    stmt = select(Asset).where(Asset.id == asset_id)
    if for_update:
        stmt = stmt.with_for_update()
    asset = (await session.execute(stmt)).scalar_one_or_none()
    if asset is None:
        raise NotFoundError("asset.not_found", f"No image with id {asset_id}.", title="Image not found")
    return asset


async def publish_asset(session: AsyncSession, asset: Asset) -> None:
    await session.flush()
    await publish(session, ASSET_EVENT, asset_to_dict(asset))


async def publish_deleted(session: AsyncSession, event_type: str, record_id: uuid.UUID, **extra: str) -> None:
    await publish(session, event_type, {"id": str(record_id), **extra})
