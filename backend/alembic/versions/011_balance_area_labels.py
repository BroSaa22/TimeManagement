"""Preserve sphere names with saved balance check-ins."""

import sqlalchemy as sa
from alembic import op

revision = "011"
down_revision = "010"


def upgrade() -> None:
    op.add_column("balance_checkins", sa.Column("area_labels", sa.JSON()))


def downgrade() -> None:
    op.drop_column("balance_checkins", "area_labels")
