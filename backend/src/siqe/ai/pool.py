"""Bounded LRU pool for keeping warm loaded models resident across sequential jobs."""

from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass
from threading import Lock
from typing import Any


@dataclass(slots=True)
class _Entry[T]:
    value: T
    size_bytes: int


class ModelPool[T]:
    """Thread-safe LRU cache bounded by entry count and optional byte budget."""

    def __init__(self, max_models: int = 2, max_bytes: int | None = None) -> None:
        self.max_models = max(1, int(max_models))
        self.max_bytes = max_bytes
        self._entries: OrderedDict[str, _Entry[T]] = OrderedDict()
        self._total_bytes = 0
        self._lock = Lock()
        self._hits = 0
        self._misses = 0
        self._evictions = 0

    def get_or_load(
        self,
        key: str,
        loader: Callable[[], T],
        *,
        size_bytes: int = 0,
        on_evict: Callable[[T], Any] | None = None,
    ) -> T:
        with self._lock:
            entry = self._entries.get(key)
            if entry is not None:
                self._hits += 1
                self._entries.move_to_end(key)
                return entry.value
            self._misses += 1

        value = loader()

        evicted: list[T] = []
        with self._lock:
            existing = self._entries.get(key)
            if existing is not None:
                self._entries.move_to_end(key)
                if on_evict is not None and existing.value is not value:
                    evicted.append(value)
                value = existing.value
            else:
                self._entries[key] = _Entry(value=value, size_bytes=max(0, int(size_bytes)))
                self._total_bytes += max(0, int(size_bytes))
                while len(self._entries) > self.max_models or (
                    self.max_bytes is not None
                    and len(self._entries) > 1
                    and self._total_bytes > self.max_bytes
                ):
                    _, old = self._entries.popitem(last=False)
                    self._total_bytes -= old.size_bytes
                    self._evictions += 1
                    if on_evict is not None:
                        evicted.append(old.value)

        for item in evicted:
            if on_evict is not None:
                on_evict(item)
        return value

    def remove(self, key: str, *, on_evict: Callable[[T], Any] | None = None) -> None:
        removed: T | None = None
        with self._lock:
            old = self._entries.pop(key, None)
            if old is not None:
                self._total_bytes -= old.size_bytes
                removed = old.value
        if removed is not None and on_evict is not None:
            on_evict(removed)

    def clear(self, *, on_evict: Callable[[T], Any] | None = None) -> None:
        items: list[T] = []
        with self._lock:
            while self._entries:
                _, old = self._entries.popitem(last=False)
                items.append(old.value)
            self._total_bytes = 0
        if on_evict is not None:
            for item in items:
                on_evict(item)

    def stats(self) -> dict[str, int]:
        with self._lock:
            return {
                "hits": self._hits,
                "misses": self._misses,
                "evictions": self._evictions,
                "resident": len(self._entries),
                "bytes": self._total_bytes,
            }
