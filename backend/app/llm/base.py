"""LLM provider ABC and model routing via config."""

from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass
class LLMCallParams:
    model: str
    messages: list[dict]
    json_schema: dict | None = None
    max_tokens: int = 2000
    temperature: float = 0.7
    stream: bool = False
    web_search_query: str | None = None


class LLMProvider(ABC):
    @abstractmethod
    async def chat(self, params: LLMCallParams):
        """Return OpenAI response object."""
        ...


class ModelRouter:
    """Resolve which model to use for a given endpoint."""

    def __init__(self, config: dict[str, str]):
        self._models = config  # e.g. {"goal_breakdown": "openai/gpt-4o-mini", ...}

    def get(self, endpoint: str, premium: bool = False) -> str:
        """Return model name for endpoint. If premium, try _PREMIUM suffix."""
        if premium:
            key = f"{endpoint}_premium"
            model = self._models.get(key)
            if model:
                return model
        return self._models.get(endpoint, self._models.get("default", "openai/gpt-4o-mini"))
