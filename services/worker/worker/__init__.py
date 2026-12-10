"""Entry point for Celery processes.

Tasks are defined next to the code they belong to (app/modules/*/tasks.py) and registered
on the shared Celery app, so this package only needs to expose it:

    celery -A worker worker --loglevel=INFO
    celery -A worker beat --loglevel=INFO
"""

from app.core.celery_app import celery_app

app = celery_app

__all__ = ["app", "celery_app"]
