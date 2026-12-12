"""Container health check for the Carely image (API, Celery worker and Celery beat).

One image runs three kinds of process, so the check looks at what the container is running:

- Celery worker or beat: the heartbeat that beat schedules and the worker records in Redis
  must be fresher than 180 seconds (the same rule the API's /health uses).
- Anything else (the API): GET http://127.0.0.1:8000/health/live must answer 200.

Standard library plus the `redis` package that the app already depends on. Exit 0 = healthy.
"""

import os
import sys
import time
import urllib.request

HEARTBEAT_KEY = "system:worker_heartbeat"
HEARTBEAT_MAX_AGE_SECONDS = 180


def _pid1_cmdline() -> str:
    try:
        with open("/proc/1/cmdline", "rb") as f:
            return f.read().replace(b"\0", b" ").decode(errors="replace")
    except OSError:
        return ""


def check_celery() -> None:
    from redis import Redis

    url = os.environ.get("REDIS_URL", "redis://localhost:6379/0")
    with Redis.from_url(url, socket_timeout=3, socket_connect_timeout=3) as client:
        last = client.get(HEARTBEAT_KEY)
    if last is None:
        raise RuntimeError("no worker heartbeat in Redis yet")
    age = time.time() - float(last)
    if age > HEARTBEAT_MAX_AGE_SECONDS:
        raise RuntimeError(f"last worker heartbeat was {int(age)}s ago")


def check_api() -> None:
    port = os.environ.get("PORT", "8000")
    with urllib.request.urlopen(f"http://127.0.0.1:{port}/health/live", timeout=4) as resp:
        if resp.status != 200:
            raise RuntimeError(f"/health/live answered {resp.status}")


def main() -> int:
    try:
        if "celery" in _pid1_cmdline():
            check_celery()
        else:
            check_api()
    except Exception as exc:
        print(f"unhealthy: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
