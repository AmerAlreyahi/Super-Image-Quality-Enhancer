"""API keys and signing in with one (when ``SIQE_API_AUTH=keys``)."""

import time
import uuid
from collections import deque

from fastapi import APIRouter, Request, Response, status
from sqlalchemy import select

from siqe.api.deps import SessionDep, SettingsDep
from siqe.api.schemas import ApiKeyCreatedOut, ApiKeyIn, ApiKeyOut, ApiKeyPatchIn, AuthStatusOut, SignInIn
from siqe.auth.keys import check, create_key, forget, parse_scopes, require_scope, validate_webhook_url
from siqe.auth.middleware import COOKIE, credential
from siqe.core.errors import AppError, NotFoundError
from siqe.db.base import utcnow
from siqe.db.models import ApiKey

router = APIRouter(tags=["access"])

COOKIE_DAYS = 90
SIGNIN_MAX_FAILURES = 10
SIGNIN_WINDOW_SECONDS = 300.0
_SIGNIN_MAX_TRACKED_IPS = 2048
_failed_sign_ins: dict[str, deque[float]] = {}


def reset_sign_in_limiter() -> None:
    """Clear tracked failed sign-in attempts (primarily for tests)."""
    _failed_sign_ins.clear()


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _is_https(request: Request) -> bool:
    return request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"


def _prune_sign_in_failures(ip: str, now: float) -> deque[float] | None:
    attempts = _failed_sign_ins.get(ip)
    if attempts is None:
        return None
    cutoff = now - SIGNIN_WINDOW_SECONDS
    while attempts and attempts[0] <= cutoff:
        attempts.popleft()
    if not attempts:
        _failed_sign_ins.pop(ip, None)
        return None
    return attempts


def _check_sign_in_rate(ip: str) -> None:
    now = time.monotonic()
    attempts = _prune_sign_in_failures(ip, now)
    if attempts is not None and len(attempts) >= SIGNIN_MAX_FAILURES:
        raise AppError(
            "auth.rate_limited",
            "Too many failed sign-in attempts. Try again in a few minutes.",
            status=429,
            title="Too many attempts",
            fix="Wait a few minutes, then check your key with `siqe keys list`.",
            retryable=True,
        )


def _record_sign_in_failure(ip: str) -> None:
    now = time.monotonic()
    attempts = _prune_sign_in_failures(ip, now)
    if attempts is None:
        if len(_failed_sign_ins) >= _SIGNIN_MAX_TRACKED_IPS:
            cutoff = now - SIGNIN_WINDOW_SECONDS
            stale_ips = [k for k, v in _failed_sign_ins.items() if not v or v[-1] <= cutoff]
            for k in stale_ips:
                _failed_sign_ins.pop(k, None)
            while len(_failed_sign_ins) >= _SIGNIN_MAX_TRACKED_IPS:
                oldest_ip = next(iter(_failed_sign_ins))
                _failed_sign_ins.pop(oldest_ip, None)
        attempts = deque()
        _failed_sign_ins[ip] = attempts
    attempts.append(now)


def _clear_sign_in_failures(ip: str) -> None:
    _failed_sign_ins.pop(ip, None)


def _key_out(key: ApiKey) -> ApiKeyOut:
    return ApiKeyOut.model_validate(key, from_attributes=True)


@router.get("/auth/status", response_model=AuthStatusOut, summary="Whether this app asks for a key")
async def auth_status(request: Request, session: SessionDep, settings: SettingsDep) -> AuthStatusOut:
    if settings.api_auth == "off":
        return AuthStatusOut(mode="off", signed_in=True)
    secret = credential(request.scope)
    found = await check(session, secret) if secret else None
    return AuthStatusOut(mode="keys", signed_in=found is not None, key_name=found.name if found else None)


@router.post(
    "/auth/session",
    response_model=AuthStatusOut,
    summary="Sign this browser in with an API key",
    description="Sets an HttpOnly cookie holding the key; scripts should send the key in a header instead.",
)
async def sign_in(
    body: SignInIn, request: Request, response: Response, session: SessionDep, settings: SettingsDep
) -> AuthStatusOut:
    ip = _client_ip(request)
    _check_sign_in_rate(ip)
    key_secret = body.key.strip()
    found = await check(session, key_secret)
    if found is None:
        _record_sign_in_failure(ip)
        raise AppError(
            "auth.invalid_key",
            "That API key isn't valid. It may have been revoked.",
            status=401,
            title="Key not accepted",
            fix="Check you copied the whole key, or create a new one with `siqe keys create`.",
        )
    _clear_sign_in_failures(ip)
    response.set_cookie(
        COOKIE,
        key_secret,
        max_age=COOKIE_DAYS * 86400,
        httponly=True,
        samesite="strict",
        secure=_is_https(request),
        path="/api",
    )
    return AuthStatusOut(mode=settings.api_auth, signed_in=True, key_name=found.name)


@router.delete(
    "/auth/session",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Sign this browser out",
)
async def sign_out(request: Request) -> Response:
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    response.delete_cookie(COOKIE, path="/api", httponly=True, samesite="strict", secure=_is_https(request))
    return response


@router.get(
    "/keys",
    response_model=list[ApiKeyOut],
    dependencies=[require_scope("admin")],
    summary="API keys, newest first",
)
async def list_keys(session: SessionDep) -> list[ApiKeyOut]:
    keys = (await session.execute(select(ApiKey).order_by(ApiKey.created_at.desc()))).scalars()
    return [_key_out(k) for k in keys]


@router.post(
    "/keys",
    response_model=ApiKeyCreatedOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[require_scope("admin")],
    summary="Create an API key (the key is shown only in this response)",
)
async def new_key(body: ApiKeyIn, session: SessionDep) -> ApiKeyCreatedOut:
    try:
        key, secret = await create_key(session, body.name, scopes=body.scopes, webhook_url=body.webhook_url)
    except ValueError as exc:
        raise AppError(
            "auth.invalid_scope",
            str(exc),
            status=422,
            title="Invalid scope",
            fix="Use one or more of: run, embed, admin.",
        ) from exc
    await session.commit()
    return ApiKeyCreatedOut.model_validate({**_key_out(key).model_dump(), "secret": secret})


@router.patch(
    "/keys/{key_id}",
    response_model=ApiKeyOut,
    dependencies=[require_scope("admin")],
    summary="Update an API key's name, scopes or finish webhook",
)
async def update_key(key_id: uuid.UUID, body: ApiKeyPatchIn, session: SessionDep) -> ApiKeyOut:
    key = await session.get(ApiKey, key_id)
    if key is None:
        raise NotFoundError("auth.key_not_found", "That API key doesn't exist.", title="Key not found")
    if key.revoked_at is not None:
        raise AppError(
            "auth.key_revoked",
            "Revoked API keys cannot be modified.",
            status=409,
            title="Key revoked",
            fix="Create a new API key instead.",
        )
    fields = body.model_fields_set
    if "name" in fields and body.name is not None:
        cleaned_name = body.name.strip()[:80]
        if cleaned_name:
            key.name = cleaned_name
    if "scopes" in fields and body.scopes is not None:
        try:
            key.scopes = parse_scopes(body.scopes)
        except ValueError as exc:
            raise AppError(
                "auth.invalid_scope",
                str(exc),
                status=422,
                title="Invalid scope",
                fix="Use one or more of: run, embed, admin.",
            ) from exc
    if "webhook_url" in fields:
        key.webhook_url = validate_webhook_url(body.webhook_url)
    await session.commit()
    forget(key.hash)
    return _key_out(key)


@router.delete(
    "/keys/{key_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    dependencies=[require_scope("admin")],
    summary="Revoke an API key; anything using it stops working",
)
async def revoke_key(
    key_id: uuid.UUID, request: Request, session: SessionDep, settings: SettingsDep
) -> Response:
    key = await session.get(ApiKey, key_id)
    if key is None:
        raise NotFoundError("auth.key_not_found", "That API key doesn't exist.", title="Key not found")
    current = request.scope.get("state", {}).get("api_key")
    if settings.api_auth == "keys" and current is not None and current.key_id == key.id:
        live = (
            await session.execute(
                select(ApiKey.id).where(ApiKey.revoked_at.is_(None), ApiKey.id != key.id).limit(1)
            )
        ).first()
        if live is None:
            raise AppError(
                "auth.last_key",
                "This is the only key left and you're signed in with it, so revoking it would lock you out.",
                status=409,
                title="Last key",
                fix="Create another key first, or turn sign-in off with SIQE_API_AUTH=off.",
            )
    if key.revoked_at is None:
        key.revoked_at = utcnow()
        await session.commit()
    forget(key.hash)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
