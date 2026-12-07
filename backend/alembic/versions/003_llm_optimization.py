"""Add the LLM cache and usage columns."""
from alembic import op
import sqlalchemy as sa

revision = "003"
down_revision = "002"


def upgrade() -> None:
    conn = op.get_bind()
    conn.execute(sa.text("""
        CREATE TABLE IF NOT EXISTS llm_cache (
            id TEXT PRIMARY KEY,
            hash_key TEXT UNIQUE NOT NULL,
            response_json TEXT NOT NULL,
            created_at DATETIME,
            expires_at DATETIME NOT NULL
        )
    """))
    conn.execute(sa.text("CREATE INDEX IF NOT EXISTS idx_llm_cache_hash ON llm_cache(hash_key)"))
    conn.execute(sa.text("CREATE INDEX IF NOT EXISTS idx_llm_cache_expires ON llm_cache(expires_at)"))

    existing = {column["name"] for column in sa.inspect(conn).get_columns("llm_usage")}
    additions = (
        ("cache_hit", sa.Boolean()),
        ("estimated_cost_rub", sa.Float()),
        ("actual_cost_rub", sa.Float()),
    )
    for name, kind in additions:
        if name not in existing:
            op.add_column("llm_usage", sa.Column(name, kind, server_default="0"))


def downgrade() -> None:
    conn = op.get_bind()
    existing = {column["name"] for column in sa.inspect(conn).get_columns("llm_usage")}
    for name in ("actual_cost_rub", "estimated_cost_rub", "cache_hit"):
        if name in existing:
            op.drop_column("llm_usage", name)
    conn.execute(sa.text("DROP TABLE IF EXISTS llm_cache"))
