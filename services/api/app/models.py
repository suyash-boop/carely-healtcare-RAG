"""Imports every module's ORM models so Alembic sees all tables.

Add one import line here whenever a module gets a models.py, for example:

    from app.modules.patients import models as _patients  # noqa: F401
"""

from app.core.db import Base

metadata = Base.metadata
