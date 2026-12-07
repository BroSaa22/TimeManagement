"""Extended LLM models — LLMUsage with new columns + LLMCache ORM."""

from sqlalchemy import Column, String, Text, Integer, DateTime, Float, Boolean, ForeignKey
from datetime import datetime
from uuid import uuid4
from ..database import Base


class LLMUsage(Base):
    __tablename__ = "llm_usage"

    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    model = Column(String, nullable=False)
    prompt_tokens = Column(Integer)
    completion_tokens = Column(Integer)
    cost_kopecks = Column(Integer)  # legacy, kept for compatibility
    latency_ms = Column(Integer)
    created_at = Column(DateTime, default=datetime.utcnow)
    endpoint = Column(String)
    status = Column(String, default="success")

    # New columns (Phase 1 optimization)
    cache_hit = Column(Boolean, default=False)
    estimated_cost_rub = Column(Float, default=0.0)
    actual_cost_rub = Column(Float, default=0.0)


class LLMCache(Base):
    __tablename__ = "llm_cache"

    id = Column(String, primary_key=True)
    hash_key = Column(String, unique=True, nullable=False, index=True)
    response_json = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    expires_at = Column(DateTime, nullable=False, index=True)
