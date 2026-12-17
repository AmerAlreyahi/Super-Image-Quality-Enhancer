"""Signed finish webhook delivery for jobs created by a Connected App API key."""

import hashlib
import hmac
import json
import uuid

import httpx
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from siqe.core.logging import get_logger
from siqe.db.models import ApiKey, Job
from siqe.jobs.records import job_to_dict

log = get_logger(__name__)

WEBHOOK_TIMEOUT_SECONDS = 5.0


def sign_webhook(key_hash: str, body: bytes) -> str:
    """Compute ``sha256=<hex>`` HMAC over ``body`` keyed by the key's stored SHA-256 digest."""
    digest = hmac.new(key_hash.encode("utf-8"), body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


async def deliver_job_webhook(
    sessionmaker: async_sessionmaker[AsyncSession],
    job_id: uuid.UUID,
    *,
    client: httpx.AsyncClient | None = None,
) -> bool:
    """Send a signed ``job.finished`` webhook if the job's API key has a live webhook URL."""
    async with sessionmaker() as session:
        job = await session.get(Job, job_id)
        if job is None or job.key_id is None:
            return False
        key = await session.get(ApiKey, job.key_id)
        if key is None or key.revoked_at is not None or not key.webhook_url:
            return False
        webhook_url = key.webhook_url
        key_hash = key.hash
        payload = {"event": "job.finished", "job": job_to_dict(job)}

    body = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "X-SIQE-Event": "job.finished",
        "X-SIQE-Signature": sign_webhook(key_hash, body),
    }

    try:
        if client is not None:
            resp = await client.post(webhook_url, content=body, headers=headers)
        else:
            async with httpx.AsyncClient(timeout=WEBHOOK_TIMEOUT_SECONDS) as owned:
                resp = await owned.post(webhook_url, content=body, headers=headers)
        if 200 <= resp.status_code < 300:
            log.info("webhook.delivered", job_id=str(job_id), status=resp.status_code)
            return True
        log.warning("webhook.http_error", job_id=str(job_id), status=resp.status_code)
        return False
    except Exception as exc:
        log.warning("webhook.failed", job_id=str(job_id), error=str(exc))
        return False
