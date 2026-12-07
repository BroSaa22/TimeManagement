"""Pricing for LLM models (USD per 1M tokens) + RUB conversion."""

PRICING: dict[str, dict] = {
    "openai/gpt-4o-mini": {"input": 0.15, "output": 0.60},
    "anthropic/claude-3-5-sonnet": {"input": 3.0, "output": 15.0},
    "anthropic/claude-sonnet-4-20250514": {"input": 3.0, "output": 15.0},
    "grok-2-1212": {"input": 2.0, "output": 10.0},
}

USD_TO_RUB: float = 95  # fixed rate for v1; configurable via .env
POLZA_WEB_SEARCH_RUB = 0.50

# Polza's catalog quotes these rates directly in RUB per million tokens.
POLZA_CHAT_PRICING_RUB = {
    "deepseek/deepseek-v4.1-flash-1017": (2.392128, 23.92128),
}


def get_pricing(model: str) -> dict:
    return PRICING.get(model, {"input": 0.0, "output": 0.0})


def estimate_cost_rub(
    model: str, prompt_tokens: int, completion_tokens: int, usd_to_rub: float | None = None
) -> float:
    if model in POLZA_CHAT_PRICING_RUB:
        input_rate, output_rate = POLZA_CHAT_PRICING_RUB[model]
        return (prompt_tokens * input_rate + completion_tokens * output_rate) / 1_000_000
    rate = usd_to_rub or USD_TO_RUB
    p = get_pricing(model)
    cost_usd = (prompt_tokens / 1_000_000 * p["input"]) + (completion_tokens / 1_000_000 * p["output"])
    return round(cost_usd * rate, 2)
