"""freely licensed images loaded from Wikimedia: medicine photos and guideline pictures

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-12 15:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

MEDICINE = [
    ("external_url", 500),
    ("credit", 300),
    ("license", 60),
    ("license_url", 300),
    ("source_url", 500),
]
DOCUMENT = [
    ("image_url", 500),
    ("image_alt", 300),
    ("image_credit", 300),
    ("image_license", 60),
    ("image_license_url", 300),
    ("image_source_url", 500),
]


def upgrade() -> None:
    op.alter_column("medicine_images", "object_key", existing_type=sa.String(300), nullable=True)
    for name, size in MEDICINE:
        op.add_column("medicine_images", sa.Column(name, sa.String(size), nullable=True))
    for name, size in DOCUMENT:
        op.add_column("source_documents", sa.Column(name, sa.String(size), nullable=True))


def downgrade() -> None:
    for name, _ in DOCUMENT:
        op.drop_column("source_documents", name)
    op.execute("DELETE FROM medicine_images WHERE object_key IS NULL")
    for name, _ in MEDICINE:
        op.drop_column("medicine_images", name)
    op.alter_column("medicine_images", "object_key", existing_type=sa.String(300), nullable=False)
