"""tracker tables

Revision ID: 002
Revises: 001
Create Date: 2024-01-02

"""
from alembic import op
import sqlalchemy as sa

revision = '002'
down_revision = '001'

def upgrade() -> None:
    op.create_table('goals',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('user_id', sa.String(), nullable=False),
        sa.Column('title', sa.String(), nullable=False),
        sa.Column('description', sa.Text()),
        sa.Column('deadline', sa.DateTime()),
        sa.Column('status', sa.String()),
        sa.Column('priority', sa.String()),
        sa.Column('created_at', sa.DateTime()),
        sa.Column('deleted_at', sa.DateTime()),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id')
    )
    
    op.create_table('plans',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('goal_id', sa.String(), nullable=False),
        sa.Column('title', sa.String(), nullable=False),
        sa.Column('description', sa.Text()),
        sa.Column('status', sa.String()),
        sa.Column('order_index', sa.Integer()),
        sa.Column('deleted_at', sa.DateTime()),
        sa.ForeignKeyConstraint(['goal_id'], ['goals.id']),
        sa.PrimaryKeyConstraint('id')
    )
    
    op.create_table('tasks',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('plan_id', sa.String()),
        sa.Column('user_id', sa.String(), nullable=False),
        sa.Column('title', sa.String(), nullable=False),
        sa.Column('description', sa.Text()),
        sa.Column('status', sa.String()),
        sa.Column('priority', sa.String()),
        sa.Column('estimated_minutes', sa.Integer()),
        sa.Column('due_date', sa.DateTime()),
        sa.Column('tags_json', sa.Text()),
        sa.Column('created_at', sa.DateTime()),
        sa.Column('completed_at', sa.DateTime()),
        sa.Column('deleted_at', sa.DateTime()),
        sa.ForeignKeyConstraint(['plan_id'], ['plans.id']),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id')
    )
    
    op.create_table('tags',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('user_id', sa.String(), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('color', sa.String()),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id')
    )
    
    op.create_table('time_entries',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('task_id', sa.String(), nullable=False),
        sa.Column('user_id', sa.String(), nullable=False),
        sa.Column('started_at', sa.DateTime(), nullable=False),
        sa.Column('ended_at', sa.DateTime()),
        sa.Column('duration_sec', sa.Integer()),
        sa.Column('note', sa.Text()),
        sa.ForeignKeyConstraint(['task_id'], ['tasks.id']),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id')
    )
    
    op.create_table('habits',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('user_id', sa.String(), nullable=False),
        sa.Column('title', sa.String(), nullable=False),
        sa.Column('frequency', sa.String()),
        sa.Column('streak', sa.Integer()),
        sa.Column('last_done_at', sa.DateTime()),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id')
    )
    
    op.create_table('habit_logs',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('habit_id', sa.String(), nullable=False),
        sa.Column('date', sa.Date(), nullable=False),
        sa.Column('done', sa.Boolean()),
        sa.ForeignKeyConstraint(['habit_id'], ['habits.id']),
        sa.PrimaryKeyConstraint('id')
    )
    
    op.create_table('llm_insights',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('user_id', sa.String(), nullable=False),
        sa.Column('type', sa.String(), nullable=False),
        sa.Column('content', sa.Text()),
        sa.Column('status', sa.String()),
        sa.Column('created_at', sa.DateTime()),
        sa.Column('context_json', sa.Text()),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id')
    )
    
    op.create_table('llm_usage',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('user_id', sa.String(), nullable=False),
        sa.Column('model', sa.String(), nullable=False),
        sa.Column('prompt_tokens', sa.Integer()),
        sa.Column('completion_tokens', sa.Integer()),
        sa.Column('cost_kopecks', sa.Integer()),
        sa.Column('latency_ms', sa.Integer()),
        sa.Column('created_at', sa.DateTime()),
        sa.Column('endpoint', sa.String()),
        sa.Column('status', sa.String()),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id')
    )

def downgrade() -> None:
    op.drop_table('llm_usage')
    op.drop_table('llm_insights')
    op.drop_table('habit_logs')
    op.drop_table('habits')
    op.drop_table('time_entries')
    op.drop_table('tags')
    op.drop_table('tasks')
    op.drop_table('plans')
    op.drop_table('goals')
