"""Persist balance check-ins, Eisenhower quadrants and focus durations."""

import sqlalchemy as sa
from alembic import op

revision = "010"
down_revision = "009"


def upgrade() -> None:
    op.add_column("tasks", sa.Column("eisenhower_quadrant", sa.String()))
    with op.batch_alter_table("time_entries") as batch:
        batch.alter_column("task_id", existing_type=sa.String(), nullable=True)
        batch.add_column(sa.Column("target_seconds", sa.Integer()))
    op.create_table(
        "balance_checkins",
        sa.Column("user_id", sa.String(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("day", sa.Date(), primary_key=True),
        sa.Column("scores", sa.JSON(), nullable=False),
        sa.Column("reflection", sa.Text(), nullable=False),
        sa.Column("next_step", sa.String(), nullable=False),
        sa.Column("action_task_id", sa.String(), sa.ForeignKey("tasks.id", ondelete="SET NULL")),
    )


def downgrade() -> None:
    # Older versions cannot represent focus sessions started without a task.
    if op.get_bind().execute(sa.text("SELECT 1 FROM time_entries WHERE task_id IS NULL LIMIT 1")).first():
        raise RuntimeError("Downgrade requires assigning a task to each standalone focus session.")
    op.drop_table("balance_checkins")
    with op.batch_alter_table("time_entries") as batch:
        batch.drop_column("target_seconds")
        batch.alter_column("task_id", existing_type=sa.String(), nullable=False)
    op.drop_column("tasks", "eisenhower_quadrant")
