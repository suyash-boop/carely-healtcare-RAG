# syntax=docker/dockerfile:1
#
# One image for the API, the Celery worker, Celery beat and the one-off migration step
# (only the command differs). Build context is the repository root, because the Python code
# is a uv workspace:
#
#   docker build -f services/api/Dockerfile -t carely-api .
#
# Development (compose.yaml) uses this same image, overrides the command with
# `uvicorn --reload` and mounts the source over /srv/services/api/app and
# /srv/packages/agents/agents. Workspace packages are installed in editable mode so those
# mounts take effect; keep the /srv paths stable.

ARG PYTHON_IMAGE=python:3.13-slim

# ---------------------------------------------------------------------------------------
# Build stage: resolve and install dependencies with uv into /opt/venv.
# ---------------------------------------------------------------------------------------
FROM ${PYTHON_IMAGE} AS builder

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/opt/venv

RUN pip install --no-cache-dir uv==0.13.14

WORKDIR /srv

# Dependencies first, so code changes don't reinstall them.
COPY pyproject.toml uv.lock ./
COPY services/api/pyproject.toml services/api/
COPY services/worker/pyproject.toml services/worker/
COPY packages/agents/pyproject.toml packages/agents/
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --all-packages --no-install-workspace

COPY services/api services/api
COPY services/worker services/worker
COPY packages/agents packages/agents
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --all-packages \
    && python -m compileall -q services packages

# ---------------------------------------------------------------------------------------
# Runtime stage: Python, the virtualenv and the code. No uv, no compilers, no dev tools.
# ---------------------------------------------------------------------------------------
FROM ${PYTHON_IMAGE} AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONFAULTHANDLER=1 \
    PATH="/opt/venv/bin:$PATH"

# A fixed, unprivileged user. The code stays owned by root, so the app can't modify itself.
RUN groupadd --system --gid 1000 app \
    && useradd --system --uid 1000 --gid app --create-home --home-dir /home/app \
       --shell /usr/sbin/nologin app

COPY --from=builder /opt/venv /opt/venv
COPY --from=builder /srv /srv
COPY infra/docker/healthcheck.py /usr/local/bin/carely-healthcheck

USER app
WORKDIR /srv/services/api
EXPOSE 8000

# API: /health/live. Worker and beat: the Redis heartbeat. Compose files may override this.
HEALTHCHECK --interval=30s --timeout=10s --start-period=90s --retries=3 \
    CMD ["python", "/usr/local/bin/carely-healthcheck"]

# Production API. Set WEB_CONCURRENCY for more uvicorn worker processes (compose.prod.yaml
# sets it from API_WORKERS; it is not set here, so dev's --reload doesn't warn about it).
# Only Caddy can reach port 8000 (private Docker network), so its forwarded headers are
# trusted and the app sees the real client IP.
CMD ["uvicorn", "app.main:app", \
     "--host", "0.0.0.0", "--port", "8000", \
     "--proxy-headers", "--forwarded-allow-ips", "*", \
     "--no-server-header", "--timeout-graceful-shutdown", "30", \
     "--timeout-keep-alive", "75"]
