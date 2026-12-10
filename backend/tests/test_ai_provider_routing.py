"""AI_PROVIDER decides where generation AND the safety check send text.

Gemini is the only registered provider; providers are chosen by config from
app/ai/registry.py.
"""

import pytest
from fastapi import HTTPException

from app.ai import registry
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


def test_default_provider_is_gemini():
    from app.core.config import Settings
    assert Settings.model_fields["AI_PROVIDER"].default == "gemini"


def test_only_gemini_is_registered():
    assert list(registry.PROVIDERS) == ["gemini"]


def test_no_ollama_left_in_app_code():
    from pathlib import Path
    app_dir = Path(registry.__file__).resolve().parents[1]
    hits = [
        str(p) for p in app_dir.rglob("*")
        if p.suffix in (".py", ".yml") and "ollama" in p.read_text(encoding="utf-8").lower()
    ]
    assert hits == []


def test_rails_config_file_has_no_hardcoded_model():
    text = (gs.CONFIG_PATH / "config.yml").read_text(encoding="utf-8")
    assert "googleapis" not in text and "gemini" not in text.lower().split("#")[0]


def test_gemini_guardrails_use_gemini_endpoint(provider):
    provider("gemini", key="test-key")
    spec = gs.main_model_spec()
    assert spec["engine"] == "openai"
    assert "generativelanguage.googleapis.com" in spec["parameters"]["base_url"]
    assert spec["parameters"]["api_key"] == "test-key"
    assert settings.ai_model == settings.GEMINI_MODEL


def test_openai_is_a_legacy_alias_for_gemini(provider):
    provider("openai", key="k")
    assert settings.ai_provider == "gemini"


def test_gemini_without_key_fails_clearly(provider):
    provider("gemini")
    with pytest.raises(gs.GuardrailsNotConfigured, match="GEMINI_API_KEY"):
        gs.main_model_spec()
    with pytest.raises(ValueError, match="GEMINI_API_KEY"):
        real_get_ai_provider()


@pytest.mark.parametrize("name", ["ollama", "mystery"])
def test_unregistered_provider_rejected(provider, name):
    provider(name)
    with pytest.raises(ValueError, match="Unsupported AI_PROVIDER"):
        _ = settings.ai_provider


def test_new_provider_is_added_by_registry_entry_only(provider, monkeypatch):
    class Dummy:
        pass

    import sys
    import types
    mod = types.ModuleType("dummy_provider_mod")
    mod.DummyProvider = Dummy
    monkeypatch.setitem(sys.modules, "dummy_provider_mod", mod)
    monkeypatch.setitem(registry.PROVIDERS, "dummy", registry.ProviderSpec(
        provider_class="dummy_provider_mod:DummyProvider",
        model=lambda s: "dummy-1",
        guardrails_model=lambda s: {"type": "main", "engine": "dummy", "model": "dummy-1"},
    ))
    provider("dummy")
    assert isinstance(real_get_ai_provider(), Dummy)
    assert gs.main_model_spec()["engine"] == "dummy"
    assert settings.ai_model == "dummy-1"


def _broken():
    raise ConnectionError("connection refused")


def test_guardrail_error_shows_real_cause_in_dev(provider, monkeypatch):
    provider("gemini", key="k")
    monkeypatch.setattr(settings, "APP_ENV", "development")
    monkeypatch.setattr(gs, "get_guardrails", _broken)
    with pytest.raises(HTTPException) as exc:
        gs.GuardrailsService.check_input("tidy my desk")
    assert exc.value.status_code == 503
    assert "ConnectionError" in exc.value.detail and "gemini" in exc.value.detail


def test_guardrail_error_is_generic_in_production(provider, monkeypatch):
    provider("gemini", key="k")
    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(gs, "get_guardrails", _broken)
    with pytest.raises(HTTPException) as exc:
        gs.GuardrailsService.check_output("step text")
    assert exc.value.detail == "Safety validation is unavailable."


def test_gemini_calls_have_a_time_limit(provider):
    """An overloaded Gemini must not keep a child waiting for minutes."""
    provider("gemini", key="test-key")
    params = gs.main_model_spec()["parameters"]
    assert params["timeout"] * (params["max_retries"] + 1) <= settings.AI_TIMEOUT_SECONDS <= 15
    assert params["max_retries"] == 1  # needed to replace a stale connection

    options = real_get_ai_provider().client._api_client._http_options
    assert options.timeout == settings.AI_TIMEOUT_SECONDS * 1000
    assert options.retry_options.attempts == 1
