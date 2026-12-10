# One image for the API, the Celery worker and Celery beat (the command differs).
# Build context is the repository root, because the Python code is a uv workspace.
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    PATH="/opt/venv/bin:$PATH"

RUN pip install --no-cache-dir uv==0.13.14 \
    && useradd --create-home --uid 1000 app

WORKDIR /srv

# Dependencies first, so code changes don't reinstall them.
COPY pyproject.toml uv.lock ./
COPY services/api/pyproject.toml services/api/
COPY services/worker/pyproject.toml services/worker/
COPY packages/agents/pyproject.toml packages/agents/
RUN uv sync --frozen --no-dev --all-packages --no-install-workspace

COPY services/api services/api
COPY services/worker services/worker
COPY packages/agents packages/agents
RUN uv sync --frozen --no-dev --all-packages && chown -R app:app /srv

USER app
WORKDIR /srv/services/api
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
