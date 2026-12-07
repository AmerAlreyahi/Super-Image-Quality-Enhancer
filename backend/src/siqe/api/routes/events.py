import asyncio
import json
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from siqe.api.deps import EventsDep, SettingsDep

router = APIRouter(tags=["events"])

KEEPALIVE_SECONDS = 15


def _sse_frame(event_name: str, data: dict[str, Any], event_id: int | None = None) -> str:
    lines: list[str] = [f"event: {event_name}"]
    if event_id is not None:
        lines.append(f"id: {event_id}")
    lines.append(f"data: {json.dumps(data, default=str, separators=(',', ':'))}")
    return "\n".join(lines) + "\n\n"


@router.get("/events/stream", summary="Server-Sent Events stream for UI live updates")
async def events_stream(request: Request, hub: EventsDep, settings: SettingsDep) -> StreamingResponse:
    """Live events over SSE (`events.hello`, `job.updated`, `flow.run`, `forge.*`, `model.updated`)."""
    last_id_hdr = request.headers.get("last-event-id")
    last_id = int(last_id_hdr) if last_id_hdr and last_id_hdr.isdigit() else None

    async def generate() -> AsyncIterator[str]:
        queue: asyncio.Queue[dict[str, Any]] = hub.subscribe()
        last_sent_id = last_id or 0
        try:
            yield _sse_frame("message", {"type": "events.hello", "data": {"version": settings.version}})
            if last_id is not None:
                for eid, ev in hub.replay_since(last_id):
                    if eid > last_sent_id:
                        last_sent_id = eid
                    yield _sse_frame("message", {"type": ev.get("type"), "data": ev.get("data", {})}, eid)
            while True:
                if await request.is_disconnected():
                    break
                try:
                    ev = await asyncio.wait_for(queue.get(), timeout=KEEPALIVE_SECONDS)
                except TimeoutError:
                    yield ": keep-alive\n\n"
                    continue
                ev_id = ev.get("_event_id")
                if isinstance(ev_id, int):
                    if ev_id <= last_sent_id:
                        continue
                    last_sent_id = ev_id
                yield _sse_frame(
                    "message",
                    {"type": ev.get("type"), "data": ev.get("data", {})},
                    int(ev_id) if isinstance(ev_id, int) else None,
                )
        finally:
            hub.unsubscribe(queue)

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
