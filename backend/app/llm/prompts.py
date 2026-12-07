"""Load and render prompt templates from prompts/*.md."""

from pathlib import Path

_PROMPTS_DIR: Path | None = None


def _find_prompts_dir() -> Path:
    """Search for prompts/ directory: package root -> project root."""
    global _PROMPTS_DIR
    if _PROMPTS_DIR is not None:
        return _PROMPTS_DIR

    # Try relative to this file (backend/app/llm/prompts.py -> backend/prompts)
    candidate = Path(__file__).resolve().parent.parent.parent.parent / "prompts"
    if candidate.is_dir() and (candidate / "chat.md").exists():
        _PROMPTS_DIR = candidate
        return candidate

    # Fallback: cwd
    candidate = Path.cwd() / "prompts"
    if candidate.is_dir():
        _PROMPTS_DIR = candidate
        return candidate

    _PROMPTS_DIR = candidate  # cache even if missing, for consistent errors
    return candidate


def load_prompt(name: str) -> str:
    """Load prompt from prompts/{name}.md, strip heading comments."""
    path = _find_prompts_dir() / f"{name}.md"
    text = path.read_text(encoding="utf-8")
    # Remove markdown headings (## ...) for cleaner LLM input
    return text.strip()


def render_prompt(template: str, **kwargs: str | int) -> str:
    """Replace {{var}} placeholders with values."""
    result = template
    for key, value in kwargs.items():
        result = result.replace(f"{{{{{key}}}}}", str(value))
    return result


def get_prompt(name: str, **kwargs: str | int) -> str:
    """Load and render a prompt in one call."""
    return render_prompt(load_prompt(name), **kwargs)
