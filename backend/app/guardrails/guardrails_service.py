"""
Input/output safety checks (NeMo Guardrails self-check rails).

The judge model follows AI_PROVIDER, so the safety check never sends a
child's text anywhere the generation itself would not:
- ollama -> the local Ollama server (OpenAI-compatible endpoint)
- gemini -> Google's Gemini endpoint (only when explicitly configured)
"""

import logging
from functools import lru_cache
from pathlib import Path

from fastapi import HTTPException
from nemoguardrails import LLMRails, RailsConfig
from nemoguardrails.rails.llm.config import Model
from nemoguardrails.rails.llm.options import RailStatus, RailType

from app.core.config import settings
from app.core.errors import unavailable_detail

logger = logging.getLogger(__name__)

CONFIG_PATH = Path(__file__).parent / "config"
GEMINI_OPENAI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"


class GuardrailsNotConfigured(RuntimeError):
    pass


def main_model_spec() -> dict:
    """The judge model for the rails, derived from AI_PROVIDER."""
    provider = settings.ai_provider
    if provider == "ollama":
        return {
            "type": "main",
            "engine": "ollama",
            "model": settings.OLLAMA_MODEL,
            "parameters": {
                "base_url": f"{settings.OLLAMA_BASE_URL.rstrip('/')}/v1",
                "temperature": 0,
            },
        }
    if provider == "gemini":
        if not settings.gemini_api_key:
            raise GuardrailsNotConfigured("AI_PROVIDER=gemini but GEMINI_API_KEY is not set")
        return {
            "type": "main",
            "engine": "openai",
            "model": settings.GEMINI_MODEL,
            "parameters": {
                "base_url": GEMINI_OPENAI_BASE_URL,
                "api_key": settings.gemini_api_key,
                "temperature": 0,
            },
        }
    raise GuardrailsNotConfigured(f"No guardrails model for provider {provider!r}")


def build_rails_config() -> RailsConfig:
    """Rails and prompts come from config/; the model is set from settings."""
    config = RailsConfig.from_path(str(CONFIG_PATH))
    config.models = [Model(**main_model_spec())]
    return config


@lru_cache(maxsize=1)
def get_guardrails() -> LLMRails:
    return LLMRails(build_rails_config())


class GuardrailsService:

    @staticmethod
    def check_input(text: str) -> None:
        try:
            rails = get_guardrails()

            result = rails.check(
                messages=[{"role": "user", "content": text}],
                rail_types=[RailType.INPUT],
            )

            if result.status == RailStatus.BLOCKED:
                raise HTTPException(
                    status_code=400,
                    detail="Request blocked by safety policies.",
                )

        except HTTPException:
            raise
        except Exception as e:
            logger.exception("Input guardrail failed (provider=%s)", settings.ai_provider)
            raise HTTPException(
                status_code=503,
                detail=unavailable_detail("Safety validation is unavailable.", e),
            ) from e

    @staticmethod
    def check_output(text: str) -> None:
        try:
            rails = get_guardrails()

            result = rails.check(
                messages=[{"role": "assistant", "content": text}],
                rail_types=[RailType.OUTPUT],
            )

            if result.status == RailStatus.BLOCKED:
                raise HTTPException(
                    status_code=502,
                    detail="AI output failed safety validation.",
                )

        except HTTPException:
            raise
        except Exception as e:
            logger.exception("Output guardrail failed (provider=%s)", settings.ai_provider)
            raise HTTPException(
                status_code=503,
                detail=unavailable_detail("Safety validation is unavailable.", e),
            ) from e
