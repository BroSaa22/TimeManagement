"""Add updated_at to goals."""
from alembic import op
import sqlalchemy as sa

revision = "004"
down_revision = "003"


def upgrade() -> None:
    columns = sa.inspect(op.get_bind()).get_columns("goals")
    if all(column["name"] != "updated_at" for column in columns):
        op.add_column("goals", sa.Column("updated_at", sa.DateTime()))


def downgrade() -> None:
    columns = sa.inspect(op.get_bind()).get_columns("goals")
    if any(column["name"] == "updated_at" for column in columns):
        op.drop_column("goals", "updated_at")
