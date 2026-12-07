"""Add avatar_url column to users table.

Revision ID: 009
Revises: 008
Create Date: 2026-10-02
"""
from alembic import op
import sqlalchemy as sa

revision = '009'
down_revision = '008'


def upgrade() -> None:
    conn = op.get_bind()
    result = conn.execute(sa.text("PRAGMA table_info(users)")).fetchall()
    cols = [row[1] for row in result]
    if 'avatar_url' not in cols:
        op.add_column('users', sa.Column('avatar_url', sa.String(), nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    result = conn.execute(sa.text("PRAGMA table_info(users)")).fetchall()
    cols = [row[1] for row in result]
    if 'avatar_url' in cols:
        op.drop_column('users', 'avatar_url')
