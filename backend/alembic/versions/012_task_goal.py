"""Allow tasks to belong directly to a goal."""

from alembic import op

revision = "012"
down_revision = "011"


def upgrade() -> None:
    op.execute("ALTER TABLE tasks ADD COLUMN goal_id VARCHAR REFERENCES goals (id)")


def downgrade() -> None:
    op.execute("ALTER TABLE tasks DROP COLUMN goal_id")
