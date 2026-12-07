"""SQLite-based LLM response cache with TTL."""

import hashlib
import json
import sqlite3
from datetime import datetime, timedelta, timezone

_DEFAULT_TTL_HOURS = 24


def _cache_path(db_url: str) -> str:
    """Extract path from SQLite URL, or use ':memory:'."""
    if db_url.startswith("sqlite:///"):
        return db_url.replace("sqlite:///", "")
    return db_url


def _get_conn(db_url: str) -> sqlite3.Connection:
    conn = sqlite3.connect(_cache_path(db_url))
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def init_cache(db_url: str) -> None:
    """Ensure PRAGMA settings are applied. Table creation is handled by Alembic."""
    conn = _get_conn(db_url)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.commit()
    conn.close()


def cache_get(db_url: str, hash_key: str) -> str | None:
    """Return cached response if not expired, else None."""
    conn = _get_conn(db_url)
    row = conn.execute(
        "SELECT response_json FROM llm_cache WHERE hash_key = ? AND expires_at > ?",
        (hash_key, datetime.now(timezone.utc).isoformat()),
    ).fetchone()
    conn.close()
    if row:
        return row[0]
    return None


def cache_put(db_url: str, hash_key: str, response_json: str, ttl_hours: int = _DEFAULT_TTL_HOURS) -> None:
    """Store response with expiration. Upsert on duplicate hash_key."""
    now = datetime.now(timezone.utc)
    expires = now + timedelta(hours=ttl_hours)
    conn = _get_conn(db_url)
    conn.execute(
        """INSERT INTO llm_cache (id, hash_key, response_json, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(hash_key) DO UPDATE SET
               response_json = excluded.response_json,
               created_at = excluded.created_at,
               expires_at = excluded.expires_at""",
        (hash_key, hash_key, response_json, now.isoformat(), expires.isoformat()),
    )
    conn.commit()
    conn.close()


def clear_expired(db_url: str) -> int:
    """Delete expired rows. Returns count of deleted rows."""
    conn = _get_conn(db_url)
    cur = conn.execute(
        "DELETE FROM llm_cache WHERE expires_at <= ?",
        (datetime.now(timezone.utc).isoformat(),),
    )
    count = cur.rowcount
    conn.commit()
    conn.close()
    return count


def compute_hash(model: str, messages: list, json_schema: dict | None, max_tokens: int, extra: str = "") -> str:
    """Deterministic hash for cache key."""
    raw = f"{model}:{json.dumps(messages, sort_keys=True)}:{json.dumps(json_schema or {}, sort_keys=True)}:{max_tokens}:{extra}"
    return hashlib.sha256(raw.encode()).hexdigest()
