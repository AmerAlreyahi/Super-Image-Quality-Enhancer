"""Live events over PostgreSQL LISTEN/NOTIFY or an in-process bus for SQLite/single-process mode.

Workers publish inside the same transaction as the row change, so an event is only ever
delivered for data that was actually committed. Events fan out to subscribers through
bounded queues: a slow client drops old events instead of growing memory without limit.
"""

import asyncio
import contextlib
import json
from collections import deque
from collections.abc import Callable
from typing import Any

import asyncpg
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from siqe.core.logging import get_logger

log = get_logger(__name__)

CHANNEL = "siqe_events"
# PostgreSQL rejects NOTIFY payloads of 8000 bytes or more.
MAX_PAYLOAD_BYTES = 7900
SUBSCRIBER_QUEUE_SIZE = 500

_local_hub: "EventHub | None" = None


def set_local_hub(hub: "EventHub | None") -> None:
    """Register or clear the active in-process EventHub used by transactional commits."""
    global _local_hub
    _local_hub = hub


def get_local_hub() -> "EventHub | None":
    """Return the active in-process EventHub, if one is started."""
    return _local_hub


def encode_event(event_type: str, data: dict[str, Any]) -> str:
    payload = json.dumps({"type": event_type, "data": data}, default=str, separators=(",", ":"))
    if len(payload.encode()) > MAX_PAYLOAD_BYTES:
        # Too big to carry: send a pointer so clients refetch the resource instead.
        slim = {k: data[k] for k in ("id", "kind", "state", "progress") if k in data}
        payload = json.dumps({"type": event_type, "data": {**slim, "truncated": True}}, default=str)
    return payload


async def publish(session: AsyncSession, event_type: str, data: dict[str, Any]) -> None:
    """Queue an event; deliver on PostgreSQL NOTIFY or SQLite commit."""
    bind = session.get_bind()
    dialect_name = bind.dialect.name if bind is not None else ""
    if dialect_name == "postgresql":
        await session.execute(
            text("SELECT pg_notify(:channel, :payload)"),
            {"channel": CHANNEL, "payload": encode_event(event_type, data)},
        )
        return
    pending = session.info.setdefault("_pending_events", [])
    if isinstance(pending, list):
        pending.append({"type": event_type, "data": data})


class EventHub:
    """Fanned-out event stream backed by PostgreSQL LISTEN or in-process dispatch."""

    def __init__(
        self,
        dsn: str = "",
        *,
        in_process: bool | None = None,
        connect: Callable[[str], Any] = asyncpg.connect,
    ) -> None:
        self._dsn = dsn
        self._in_process = in_process if in_process is not None else (not dsn or dsn.startswith("sqlite"))
        self._connect = connect
        self._subscribers: set[asyncio.Queue[dict[str, Any]]] = set()
        self._history: deque[tuple[int, dict[str, Any]]] = deque(maxlen=SUBSCRIBER_QUEUE_SIZE)
        self._seq = 0
        self._task: asyncio.Task[None] | None = None
        self._stopping = asyncio.Event()
        self.connected = False

    def subscribe(self) -> asyncio.Queue[dict[str, Any]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=SUBSCRIBER_QUEUE_SIZE)
        self._subscribers.add(queue)
        return queue

    def unsubscribe(self, queue: asyncio.Queue[dict[str, Any]]) -> None:
        self._subscribers.discard(queue)

    def dispatch(self, event: dict[str, Any]) -> None:
        self._seq += 1
        stamped = {**event, "_event_id": self._seq}
        self._history.append((self._seq, stamped))
        for queue in list(self._subscribers):
            if queue.full():
                with contextlib.suppress(asyncio.QueueEmpty):
                    queue.get_nowait()
            queue.put_nowait(stamped)

    def replay_since(self, last_id: int) -> list[tuple[int, dict[str, Any]]]:
        """Return buffered events with id > ``last_id`` in emission order."""
        return [(eid, ev) for eid, ev in self._history if eid > last_id]

    def _on_notify(self, _conn: object, _pid: int, _channel: str, payload: str) -> None:
        try:
            event = json.loads(payload)
        except ValueError:
            log.warning("events.bad_payload", payload=payload[:200])
            return
        self.dispatch(event)

    async def start(self) -> None:
        self._stopping.clear()
        if self._in_process:
            self.connected = True
            set_local_hub(self)
            return
        self._task = asyncio.create_task(self._run(), name="event-hub")

    async def stop(self) -> None:
        self._stopping.set()
        if self._in_process:
            self.connected = False
            if get_local_hub() is self:
                set_local_hub(None)
            return
        if self._task:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task

    async def _run(self) -> None:
        delay = 1.0
        while not self._stopping.is_set():
            conn = None
            try:
                conn = await self._connect(self._dsn)
                await conn.add_listener(CHANNEL, self._on_notify)
                self.connected = True
                delay = 1.0
                log.info("events.listening", channel=CHANNEL)
                # Tell clients to refetch anything they may have missed while disconnected.
                self.dispatch({"type": "events.resync", "data": {}})
                while not self._stopping.is_set() and not conn.is_closed():
                    await asyncio.sleep(15)
                    await conn.execute("SELECT 1")  # keepalive; raises if the link is dead
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                log.warning("events.connection_lost", error=str(exc), retry_in=delay)
            finally:
                self.connected = False
                if conn is not None and not conn.is_closed():
                    await conn.close()
            if not self._stopping.is_set():
                await asyncio.sleep(delay)
                delay = min(delay * 2, 30.0)
