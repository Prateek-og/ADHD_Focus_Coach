"""
Circuit breaker for Gemini.

When Gemini is down or overloaded, every call waits up to AI_TIMEOUT_SECONDS
before the fallback lines are used. After FAILURES failed calls within WINDOW
seconds, the breaker opens: for the next OPEN_SECONDS no call is made and the
fallback is used at once. Then calls are tried again.

Successful calls in between don't reset the count: when Gemini is overloaded
some calls get through, and the failed ones still cost the child a wait.
Only failures of the call itself count (connection errors, timeouts, server
errors). A reply that breaks the language rule or the JSON shape is not a
sign of an outage and does not count.

The state lives in this process only; that is enough for one API process.
"""

import threading
import time

FAILURES = 3
WINDOW = 60.0
OPEN_SECONDS = 60.0

_lock = threading.Lock()
_failures: list[float] = []
_open_until = 0.0


def allow(now: float | None = None) -> bool:
    """False while the breaker is open: skip Gemini and use the fallback."""
    now = time.monotonic() if now is None else now
    with _lock:
        return now >= _open_until


def record_failure(now: float | None = None) -> None:
    global _open_until
    now = time.monotonic() if now is None else now
    with _lock:
        _failures[:] = [t for t in _failures if now - t < WINDOW] + [now]
        if len(_failures) >= FAILURES:
            _open_until = now + OPEN_SECONDS
            _failures.clear()


def reset() -> None:
    """Close the breaker (tests)."""
    global _open_until
    with _lock:
        _failures.clear()
        _open_until = 0.0
