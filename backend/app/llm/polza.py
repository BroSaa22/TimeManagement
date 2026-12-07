"""Polza.ai provider (OpenAI-compatible)."""

import asyncio
import logging

import httpx
from openai import AsyncOpenAI, APIStatusError, APIConnectionError

from .base import LLMProvider, LLMCallParams

logger = logging.getLogger(__name__)

_RETRYABLE_CODES = {429, 500, 502, 503, 504}


class PolzaProvider(LLMProvider):
    def __init__(self, api_key: str, base_url: str, timeout: int = 60, proxy: str | None = None, max_retries: int = 3):
        kwargs = {"api_key": api_key, "base_url": base_url, "timeout": timeout}
        if proxy:
            kwargs["http_client"] = httpx.AsyncClient(proxy=proxy)
        self.client = AsyncOpenAI(**kwargs)
        self.max_retries = max_retries

    async def chat(self, params: LLMCallParams):
        # Build response_format with strict at correct level
        response_format = None
        if params.json_schema:
            schema = params.json_schema.copy()
            strict = schema.pop("strict", False)
            response_format = {
                "type": "json_schema",
                "json_schema": {
                    "name": schema.get("name", "output"),
                    "schema": schema.get("schema", schema),
                    "strict": strict,
                },
            }

        body = {
            "model": params.model,
            "messages": params.messages,
            "max_tokens": params.max_tokens,
            "temperature": params.temperature,
        }
        if response_format:
            body["response_format"] = response_format
        if params.web_search_query is not None:
            return await self.client.with_options(max_retries=0).chat.completions.create(
                **body,
                extra_body={
                    "plugins": [{
                        "id": "web",
                        "engine": "yandex",
                        "max_results": 3,
                        "search_prompt": params.web_search_query,
                    }],
                },
            )
        if params.stream:
            return await self.client.chat.completions.create(**body, stream=True)

        last_err: Exception | None = None
        for attempt in range(self.max_retries):
            try:
                return await self.client.chat.completions.create(**body)
            except (APIStatusError, APIConnectionError) as e:
                last_err = e
                status = getattr(e, "status_code", None)
                if status is not None and status not in _RETRYABLE_CODES:
                    raise
                if attempt == self.max_retries - 1:
                    break
                wait = 2 ** attempt  # 1s, 2s, 4s
                logger.warning("Polza attempt %d/%d failed (status=%s), retry in %ds: %s",
                               attempt + 1, self.max_retries, status, wait, e)
                await asyncio.sleep(wait)
        raise last_err if last_err else RuntimeError("Retry loop exhausted")
