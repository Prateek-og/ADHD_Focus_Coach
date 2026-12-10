"""
AI provider registry.

AI_PROVIDER (in .env) picks one entry below. Generation AND the guardrails
safety check both use that entry, so a child's text only ever goes to the one
provider that was chosen.

Gemini is the only provider today (owner's decision, see
docs/ai-provider-decision.md). To add another one later:
  1. write a class implementing app.ai.provider.AIProvider in its own module,
  2. add one ProviderSpec entry to PROVIDERS,
  3. set AI_PROVIDER=<name> (plus that provider's key/model vars) in .env.
Nothing else in the app needs to change.
"""

from dataclasses import dataclass
from importlib import import_module
from typing import Callable

from app.ai.provider import AIProvider
from app.core.config import Settings, settings

GEMINI_OPENAI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"


class ProviderNotConfigured(RuntimeError):
    pass


@dataclass(frozen=True)
class ProviderSpec:
    # "package.module:ClassName" of the AIProvider implementation (imported lazily).
    provider_class: str
    # Model name used for generation (also part of the AI response cache key).
    model: Callable[[Settings], str]
    # NeMo Guardrails "main" model spec for the self-check rails.
    guardrails_model: Callable[[Settings], dict]


def _gemini_guardrails_model(s: Settings) -> dict:
    if not s.gemini_api_key:
        raise ProviderNotConfigured("AI_PROVIDER=gemini but GEMINI_API_KEY is not set")
    return {
        "type": "main",
        "engine": "openai",  # Gemini's OpenAI-compatible endpoint
        "model": s.GEMINI_MODEL,
        "parameters": {
            "base_url": GEMINI_OPENAI_BASE_URL,
            "api_key": s.gemini_api_key,
            "temperature": 0,
            # Without these the library waits up to 10 minutes per attempt. Two
            # attempts share the limit; it needs one retry to replace a
            # connection left over from an earlier request.
            "timeout": s.AI_TIMEOUT_SECONDS / 2,
            "max_retries": 1,
        },
    }


PROVIDERS: dict[str, ProviderSpec] = {
    "gemini": ProviderSpec(
        provider_class="app.ai.gemini_provider:GeminiProvider",
        model=lambda s: s.GEMINI_MODEL,
        guardrails_model=_gemini_guardrails_model,
    ),
}

# Old .env files used AI_PROVIDER=openai for what was always Gemini.
ALIASES = {"openai": "gemini"}


def provider_name(s: Settings = settings) -> str:
    raw = s.AI_PROVIDER.strip().lower()
    name = ALIASES.get(raw, raw)
    if name not in PROVIDERS:
        raise ValueError(
            f"Unsupported AI_PROVIDER: {s.AI_PROVIDER!r} (use one of: {', '.join(PROVIDERS)})"
        )
    return name


def provider_spec(s: Settings = settings) -> ProviderSpec:
    return PROVIDERS[provider_name(s)]


def create_provider(s: Settings = settings) -> AIProvider:
    module_name, class_name = provider_spec(s).provider_class.split(":")
    return getattr(import_module(module_name), class_name)()
