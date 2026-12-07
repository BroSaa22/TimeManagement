"""Synchronize task priorities with explicitly selected matrix quadrants."""

from alembic import op

revision = "013"
down_revision = "012"


def upgrade() -> None:
    op.execute(
        """
        UPDATE tasks
        SET priority = CASE eisenhower_quadrant
            WHEN 'do' THEN 'high'
            WHEN 'schedule' THEN 'high'
            WHEN 'delegate' THEN 'medium'
            WHEN 'eliminate' THEN 'low'
        END
        WHERE eisenhower_quadrant IN ('do', 'schedule', 'delegate', 'eliminate')
        """
    )


def downgrade() -> None:
    # The previous priorities cannot be inferred from the current quadrant.
    pass
