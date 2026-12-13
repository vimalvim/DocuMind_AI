import time
from collections import defaultdict


class SlidingWindowRateLimiter:
    def __init__(self, max_requests: int, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, list[float]] = defaultdict(list)

    def check(self, key: str) -> tuple[bool, int]:
        now = time.time()
        cutoff = now - self.window_seconds
        recent = [ts for ts in self._hits[key] if ts > cutoff]

        if len(recent) >= self.max_requests:
            oldest = recent[0]
            retry_after = max(1, int(oldest + self.window_seconds - now) + 1)
            self._hits[key] = recent
            return False, retry_after

        recent.append(now)
        self._hits[key] = recent
        return True, 0

    def reset(self) -> None:
        self._hits.clear()
