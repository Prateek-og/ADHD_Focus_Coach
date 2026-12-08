"""AI_PROVIDER decides where generation AND the safety check send text.

With AI_PROVIDER=ollama nothing may be configured to reach Google.
"""

import pytest
from fastapi import HTTPException

from app.core.config import settings
from app.guardrails import guardrails_service as gs
# Captured at import, before conftest's autouse fixture swaps in a fake provider.
from app.services.ai_service import get_ai_provider as real_get_ai_provider


@pytest.fixture
def provider(monkeypatch):
    def _set(name, key=""):
        monkeypatch.setattr(settings, "AI_PROVIDER", name)
        monkeypatch.setattr(settings, "GEMINI_API_KEY", key)
        monkeypatch.setattr(settings, "OPENAI_API_KEY", "")
    return _set


def test_ollama_guardrails_stay_local(provider):
    provider("ollama")
    spec = gs.main_model_spec()
    assert spec["engine"] == "ollama"
    assert spec["parameters"]["base_url"].startswith("http://127.0.0.1:11434")
    assert "googleapis" not in repr(spec)
    cfg = gs.build_rails_config()
    assert [m.engine for m in cfg.models] == ["ollama"]
    assert "googleapis" not in repr(cfg.models)


def test_rails_config_file_has_no_hardcoded_model():
    text = (gs.CONFIG_PATH / "config.yml").read_text(encoding="utf-8")
    assert "googleapis" not in text and "gemini" not in text.lower().split("#")[0]


def test_gemini_guardrails_only_when_explicit(provider):
    provider("gemini", key="test-key")
    spec = gs.main_model_spec()
    assert spec["engine"] == "openai"
    assert "generativelanguage.googleapis.com" in spec["parameters"]["base_url"]
    assert spec["parameters"]["api_key"] == "test-key"


def test_openai_is_a_legacy_alias_for_gemini(provider):
    provider("openai", key="k")
    assert settings.ai_provider == "gemini"


def test_gemini_without_key_fails_clearly(provider):
    provider("gemini")
    with pytest.raises(gs.GuardrailsNotConfigured, match="GEMINI_API_KEY"):
        gs.main_model_spec()


def test_unknown_provider_rejected(provider):
    provider("mystery")
    with pytest.raises(ValueError, match="Unsupported AI_PROVIDER"):
        _ = settings.ai_provider


def test_get_ai_provider_follows_setting(provider):
    provider("ollama")
    from app.ai.ollama_provider import OllamaProvider
    assert isinstance(real_get_ai_provider(), OllamaProvider)
    provider("gemini")
    with pytest.raises(ValueError, match="GEMINI_API_KEY"):
        real_get_ai_provider()


def _broken():
    raise ConnectionError("connection refused to 127.0.0.1:11434")


def test_guardrail_error_shows_real_cause_in_dev(provider, monkeypatch):
    provider("ollama")
    monkeypatch.setattr(settings, "APP_ENV", "development")
    monkeypatch.setattr(gs, "get_guardrails", _broken)
    with pytest.raises(HTTPException) as exc:
        gs.GuardrailsService.check_input("tidy my desk")
    assert exc.value.status_code == 503
    assert "ConnectionError" in exc.value.detail and "ollama" in exc.value.detail


def test_guardrail_error_is_generic_in_production(provider, monkeypatch):
    provider("ollama")
    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(gs, "get_guardrails", _broken)
    with pytest.raises(HTTPException) as exc:
        gs.GuardrailsService.check_output("step text")
    assert exc.value.detail == "Safety validation is unavailable."
