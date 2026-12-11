"""Imports every module's ORM models so Alembic sees all tables.

Add one import line here whenever a module gets a models.py.
"""

from app.core.db import Base
from app.modules.assistant import models as _assistant  # noqa: F401
from app.modules.audit import models as _audit  # noqa: F401
from app.modules.clinical import models as _clinical  # noqa: F401
from app.modules.copilot import models as _copilot  # noqa: F401
from app.modules.documents import models as _documents  # noqa: F401
from app.modules.identity import models as _identity  # noqa: F401
from app.modules.knowledge import models as _knowledge  # noqa: F401
from app.modules.messaging import models as _messaging  # noqa: F401
from app.modules.patients import models as _patients  # noqa: F401
from app.modules.pharmacy import models as _pharmacy  # noqa: F401
from app.modules.practitioners import models as _practitioners  # noqa: F401
from app.modules.scheduling import models as _scheduling  # noqa: F401
from app.modules.tracking import models as _tracking  # noqa: F401

metadata = Base.metadata
