"""Main LLMService — caching, budget, rate limiting, usage logging."""

import time
import json
import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone
from urllib.parse import urlsplit
from fastapi import HTTPException
from sqlalchemy.orm import Session

from .base import LLMProvider, LLMCallParams, ModelRouter
from .cache import cache_get, cache_put, compute_hash
from .pricing import estimate_cost_rub, POLZA_WEB_SEARCH_RUB, USD_TO_RUB
from ..models.llm import LLMUsage

logger = logging.getLogger(__name__)


@dataclass
class LLMResult:
    content: str
    sources: list[dict[str, str]] = field(default_factory=list)


def search_sources(message) -> list[dict[str, str]]:
    sources = {}
    for annotation in getattr(message, "annotations", None) or ():
        citation = annotation.model_dump() if hasattr(annotation, "model_dump") else annotation
        if citation.get("type") != "url_citation":
            continue
        citation = citation.get("url_citation") or {}
        url = citation.get("url")
        if not isinstance(url, str):
            continue
        try:
            parsed = urlsplit(url)
        except ValueError:
            continue
        if parsed.scheme in {"http", "https"} and parsed.hostname and not parsed.username:
            sources.setdefault(url, {"url": url, "title": citation.get("title") or parsed.hostname})
    return list(sources.values())


class LLMService:
    def __init__(
        self,
        provider: LLMProvider,
        router: ModelRouter,
        db_url: str,
        daily_budget_rub: float = 100.0,
        daily_call_limit: int = 20,
        max_tokens_map: dict[str, int] | None = None,
        usd_to_rub: float = USD_TO_RUB,
    ):
        self.provider = provider
        self.router = router
        self.db_url = db_url
        self.daily_budget_rub = daily_budget_rub
        self.daily_call_limit = daily_call_limit
        self.max_tokens_map = max_tokens_map or {}
        self.usd_to_rub = usd_to_rub

    def _today_usage(self, user_id: str, db: Session) -> tuple[int, float]:
        """Return (call_count_today, actual_cost_rub_today) excluding cache hits."""
        today_start = datetime.now(timezone.utc).replace(
            hour=0, minute=0, second=0, microsecond=0, tzinfo=None
        )
        rows = db.query(LLMUsage).filter(
            LLMUsage.user_id == user_id,
            LLMUsage.created_at >= today_start,
            LLMUsage.cache_hit.is_(False),
        ).all()
        count = len(rows)
        cost = sum(r.actual_cost_rub or 0.0 for r in rows)
        return count, cost

    def _check_budget(self, user_id: str, db: Session, estimated_rub: float) -> str | None:
        """Return error message if budget exceeded, else None."""
        try:
            count, cost = self._today_usage(user_id, db)
        except Exception:
            return None  # Gracefully degrade if columns missing
        if count >= self.daily_call_limit:
            return f"Дневной лимит вызовов LLM ({self.daily_call_limit}) достигнут"
        if cost + estimated_rub > self.daily_budget_rub:
            return f"Превышен дневной бюджет LLM ({self.daily_budget_rub} RUB)"
        return None

    async def call(
        self,
        user_id: str,
        endpoint: str,
        messages: list[dict],
        db: Session,
        premium: bool = False,
        json_schema: dict | None = None,
        cache_extra: str = "",
        web_search_query: str | None = None,
        **kwargs,
    ) -> LLMResult:
        """Full LLM call with cache check → budget check → API call → logging."""
        model = self.router.get(endpoint, premium=premium)
        max_tokens = self.max_tokens_map.get(endpoint, kwargs.pop("max_tokens", 2000))
        temperature = kwargs.pop("temperature", 0.7)

        params = LLMCallParams(
            model=model,
            messages=messages,
            json_schema=json_schema,
            max_tokens=max_tokens,
            temperature=temperature,
            web_search_query=web_search_query,
        )

        # --- Cache check ---
        hash_key = None
        if web_search_query is None:
            hash_key = compute_hash(model, messages, json_schema, max_tokens, cache_extra)
        cached = cache_get(self.db_url, hash_key) if hash_key is not None else None
        if cached is not None:
            logger.info(f"LLM cache HIT: {endpoint} user={user_id}")
            result = json.loads(cached) if isinstance(cached, str) else cached
            # Log cache hit (no cost)
            self._log_usage(
                user_id=user_id, model=model, prompt_tokens=0, completion_tokens=0,
                cost_rub=0.0, latency_ms=0, endpoint=endpoint, status="success",
                cache_hit=True, estimated_cost_rub=0.0, actual_cost_rub=0.0, db=db,
            )
            return LLMResult(result["content"] if isinstance(result, dict) else result)

        # --- Estimate cost ---
        prompt_text = " ".join(m.get("content", "") for m in messages)
        prompt_tokens = len(prompt_text) // 4  # rough estimate
        # Use 40% of max_tokens as completion estimate (more realistic than 100%)
        estimated_completion = int(max_tokens * 0.4)
        estimated_rub = estimate_cost_rub(model, prompt_tokens, estimated_completion, self.usd_to_rub)
        if web_search_query is not None:
            estimated_rub += POLZA_WEB_SEARCH_RUB

        # --- Budget / rate check ---
        budget_err = self._check_budget(user_id, db, estimated_rub)
        if budget_err:
            logger.warning(f"LLM budget exceeded: {endpoint} user={user_id} err={budget_err}")
            self._log_usage(
                user_id=user_id, model=model, prompt_tokens=0, completion_tokens=0,
                cost_rub=0.0, latency_ms=0, endpoint=endpoint, status="budget_exceeded",
                cache_hit=False, estimated_cost_rub=estimated_rub, actual_cost_rub=0.0, db=db,
            )
            raise HTTPException(429, budget_err)

        # --- API call ---
        start = time.time()
        try:
            response = await self.provider.chat(params)
            latency_ms = int((time.time() - start) * 1000)

            usage = response.usage
            message = response.choices[0].message
            sources = search_sources(message) if web_search_query is not None else []
            actual_cost_rub = getattr(usage, "cost_rub", None)
            if actual_cost_rub is None:
                actual_cost_rub = estimate_cost_rub(model, usage.prompt_tokens, usage.completion_tokens, self.usd_to_rub)
                if sources:
                    actual_cost_rub += POLZA_WEB_SEARCH_RUB
            result = LLMResult(message.content or "", sources)

            # --- Cache result ---
            if hash_key is not None and result.content:
                cache_put(self.db_url, hash_key, json.dumps({"content": result.content}))

            # --- Log ---
            self._log_usage(
                user_id=user_id, model=model,
                prompt_tokens=usage.prompt_tokens, completion_tokens=usage.completion_tokens,
                cost_rub=actual_cost_rub, latency_ms=latency_ms, endpoint=endpoint,
                status="success", cache_hit=False,
                estimated_cost_rub=estimated_rub, actual_cost_rub=actual_cost_rub, db=db,
            )
            return result
        except Exception as e:
            latency_ms = int((time.time() - start) * 1000)
            self._log_usage(
                user_id=user_id, model=model, prompt_tokens=0, completion_tokens=0,
                cost_rub=0.0, latency_ms=latency_ms, endpoint=endpoint,
                status="error", cache_hit=False,
                estimated_cost_rub=estimated_rub, actual_cost_rub=0.0, db=db,
            )
            raise

    def _log_usage(
        self, user_id: str, model: str, prompt_tokens: int, completion_tokens: int,
        cost_rub: float, latency_ms: int, endpoint: str, status: str,
        cache_hit: bool, estimated_cost_rub: float, actual_cost_rub: float, db: Session,
    ):
        log = LLMUsage(
            user_id=user_id,
            model=model,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            cost_kopecks=int(cost_rub * 100),
            latency_ms=latency_ms,
            endpoint=endpoint,
            status=status,
            cache_hit=cache_hit,
            estimated_cost_rub=estimated_cost_rub,
            actual_cost_rub=actual_cost_rub,
        )
        db.add(log)
        # flush, not commit: let caller's transaction (api endpoint) decide commit/rollback
        # so LLMUsage rolls back if Plan/Task creation fails
        db.flush()
