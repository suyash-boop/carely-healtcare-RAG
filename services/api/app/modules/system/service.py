"""Background-job plumbing shared by the API and the worker."""

WORKER_HEARTBEAT_KEY = "system:worker_heartbeat"
# Beat sends a heartbeat every minute; allow a few misses before calling the worker down.
WORKER_HEARTBEAT_MAX_AGE_SECONDS = 180
