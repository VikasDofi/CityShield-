from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from app.utils.errors import RateLimitError


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter per client key."""

    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, client_key: str) -> None:
        """Record a hit for client_key or raise RateLimitError if limit exceeded."""
        if self.max_requests <= 0 or self.window_seconds <= 0:
            return
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            queue = self._hits[client_key]
            while queue and queue[0] <= cutoff:
                queue.popleft()
            if len(queue) >= self.max_requests:
                retry_after = max(1, int(self.window_seconds - (now - queue[0])) + 1)
                raise RateLimitError(
                    "Rate limit exceeded for AI analysis requests. Please retry shortly.",
                    retry_after_seconds=retry_after,
                )
            queue.append(now)

    def reset(self) -> None:
        """Clear recorded request windows (useful for automated tests)."""
        with self._lock:
            self._hits.clear()
