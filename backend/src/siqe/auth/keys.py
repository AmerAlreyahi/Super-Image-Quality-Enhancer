"""API keys: made once, shown once, stored only as a SHA-256 hash.

A key looks like ``siqe_<43 url-safe characters>`` (256 bits). The first 12 characters are kept
as a prefix so people can tell keys apart in the list. Checking a key costs one indexed lookup;
results are cached for a short while so a busy page doesn't hit the database for every request.
"""

import hashlib
import secrets
import time
import uuid
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Any
from urllib.parse import urlparse

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from siqe.core.errors import AppError
from siqe.db.base import utcnow
from siqe.db.models import ApiKey

KEY_PREFIX = "siqe_"
SHOWN_PREFIX = 12
CACHE_SECONDS = 30.0
# How stale "last used" may get before it is written again.
TOUCH_EVERY = timedelta(minutes=5)
ALL_SCOPES: tuple[str, ...] = ("run", "embed", "admin")
VALID_SCOPES: frozenset[str] = frozenset(ALL_SCOPES)


def parse_scopes(raw: str | list[str] | None) -> list[str]:
    """Validate and normalize requested API key scopes."""
    if raw is None:
        return list(ALL_SCOPES)
    items = (
        [part.strip().lower() for part in raw.split(",")]
        if isinstance(raw, str)
        else [part.strip().lower() for part in raw]
    )
    cleaned = [item for item in items if item]
    if not cleaned:
        raise ValueError("At least one scope is required (run, embed, admin).")
    unknown = [item for item in cleaned if item not in VALID_SCOPES]
    if unknown:
        raise ValueError(f"Unknown scope(s): {', '.join(unknown)}. Valid scopes: {', '.join(ALL_SCOPES)}.")
    # Preserve canonical order without duplicates.
    return [scope for scope in ALL_SCOPES if scope in cleaned]


@dataclass(frozen=True)
class KeyCheck:
    key_id: uuid.UUID
    name: str
    scopes: frozenset[str] = field(default_factory=lambda: frozenset(ALL_SCOPES))


_cache: dict[str, tuple[float, KeyCheck | None]] = {}


def new_secret() -> str:
    return KEY_PREFIX + secrets.token_urlsafe(32)


def digest(secret: str) -> str:
    return hashlib.sha256(secret.encode()).hexdigest()


def looks_like_key(value: str) -> bool:
    return value.startswith(KEY_PREFIX) and 20 <= len(value) <= 100


def validate_webhook_url(url: str | None) -> str | None:
    """Validate an optional finish webhook URL (http:// or https://, <= 500 chars)."""
    if url is None:
        return None
    cleaned = url.strip()
    if not cleaned:
        return None
    if len(cleaned) > 500:
        raise AppError(
            "auth.invalid_webhook_url",
            "Webhook URL is too long (maximum 500 characters).",
            status=422,
            title="Invalid webhook URL",
            fix="Use a shorter http:// or https:// endpoint URL.",
        )
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise AppError(
            "auth.invalid_webhook_url",
            "Webhook URL must be a valid http:// or https:// URL.",
            status=422,
            title="Invalid webhook URL",
            fix="Enter an http:// or https:// URL with a host name, or leave it blank.",
        )
    return cleaned


async def create_key(
    session: AsyncSession,
    name: str,
    scopes: str | list[str] | None = None,
    webhook_url: str | None = None,
) -> tuple[ApiKey, str]:
    secret = new_secret()
    key = ApiKey(
        name=name.strip()[:80] or "Key",
        prefix=secret[:SHOWN_PREFIX],
        hash=digest(secret),
        scopes=parse_scopes(scopes),
        webhook_url=validate_webhook_url(webhook_url),
    )
    session.add(key)
    await session.flush()
    return key, secret


def forget(hash_: str | None = None) -> None:
    """Drop cached results (one key's, or all), e.g. after a key is revoked."""
    if hash_ is None:
        _cache.clear()
    else:
        _cache.pop(hash_, None)


async def check(session: AsyncSession, secret: str) -> KeyCheck | None:
    """The key's identity if ``secret`` is a live key, else None."""
    if not looks_like_key(secret):
        return None
    h = digest(secret)
    now = time.monotonic()
    cached = _cache.get(h)
    if cached is not None and cached[0] > now:
        return cached[1]
    key = (
        await session.execute(select(ApiKey).where(ApiKey.hash == h, ApiKey.revoked_at.is_(None)))
    ).scalar_one_or_none()
    result = KeyCheck(key.id, key.name, frozenset(key.scopes or ALL_SCOPES)) if key is not None else None
    if key is not None and (key.last_used_at is None or utcnow() - key.last_used_at > TOUCH_EVERY):
        key.last_used_at = utcnow()
        await session.commit()
    if len(_cache) > 1000:
        _cache.clear()
    _cache[h] = (now + CACHE_SECONDS, result)
    return result


def require_scope(scope: str) -> Any:
    """FastAPI dependency checking that the authenticated API key carries ``scope``."""

    async def _check(request: Request) -> KeyCheck | None:
        api_key: KeyCheck | None = request.scope.get("state", {}).get("api_key")
        if api_key is not None and scope not in api_key.scopes:
            raise AppError(
                "auth.scope",
                f"This API key lacks the '{scope}' scope.",
                status=403,
                title="Insufficient scope",
                fix=f"Create a key with --scope {scope} (or run,embed).",
            )
        return api_key

    return Depends(_check)
