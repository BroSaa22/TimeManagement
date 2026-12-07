"""Add description column to habits table.

Revision ID: 008
Revises: 004
Create Date: 2026-10-02
"""
from alembic import op
import sqlalchemy as sa

revision = '008'
down_revision = '004'


def _column_exists(conn, table: str, column: str) -> bool:
    try:
        info = conn.execute(sa.text(f"PRAGMA table_info({table})")).fetchall()
        return any(row[1] == column for row in info)
    except sa.exc.OperationalError:
        return False


def upgrade() -> None:
    if not _column_exists(op.get_bind(), 'habits', 'description'):
        op.add_column('habits', sa.Column('description', sa.Text(), nullable=True))


def downgrade() -> None:
    if _column_exists(op.get_bind(), 'habits', 'description'):
        op.drop_column('habits', 'description')
