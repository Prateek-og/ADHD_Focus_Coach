"""AI language rule: English or formal Hindi (Devanagari) only.

Every prompt states the language; Hindi replies with Latin letters (and
English replies with Devanagari) are rejected, retried once, then replaced
by the fixed fallback lines in the same language."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.ai import fallbacks, language
from app.models.child import Child
from app.models.task import Task
from app.models.user import User
from app.services import ai_service
from tests.conftest import make_auth_header


@pytest.mark.parametrize("text,lang,ok", [
    ("अपनी किताबें बैग में रखो।", "hi", True),
    ("पृष्ठ 12 पर 5 प्रश्न हल करो।", "hi", True),       # digits are fine
    ("अपनी books बैग में रखो।", "hi", False),          # Hinglish word
    ("Apni kitaben bag mein rakho", "hi", False),      # romanized Hindi
    ("12345", "hi", False),                            # no Hindi at all
    ("Put your books in the bag.", "en", True),
    ("Put your किताबें in the bag.", "en", False),
])
def test_language_matches(text, lang, ok):
    assert language.matches(text, lang) is ok


def test_unknown_language_falls_back_to_english():
    assert language.normalize(None) == "en"
    assert language.normalize("fr") == "en"
    assert language.normalize("HI") == "hi"


def test_fallback_lines_obey_their_own_language():
    for lang in language.SUPPORTED:
        lines = [t for t, _ in fallbacks.breakdown_steps(lang)]
        lines += [fallbacks.refine_prefix(lang), fallbacks.decompose_first_step(lang)[0]]
        for line in lines:
            assert language.matches(line, lang), (lang, line)


class _RecordingProvider:
    def __init__(self, reply):
        self.reply = reply
        self.system_prompts = []

    def generate_json(self, system_prompt, user_prompt):
        self.system_prompts.append(system_prompt)
        return self.reply


def _breakdown(client, caregiver, child, db, monkeypatch, lang, reply):
    provider = _RecordingProvider(reply)
    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: provider)
    monkeypatch.setattr(ai_service, "child_language", lambda child: lang)
    t = Task(child_id=child.id, title="Tidy desk")
    db.add(t); db.commit()
    r = client.post(f"/tasks/{t.id}/breakdown", headers=make_auth_header(caregiver.clerk_user_id))
    assert r.status_code == 200
    return provider, [s["description"] for s in r.json()]


HINDI_REPLY = {"steps": [
    {"description": "मेज़ से सारी किताबें उठाओ।", "estimated_minutes": 2},
    {"description": "पेंसिलें डिब्बे में रखो।", "estimated_minutes": 2},
    {"description": "मेज़ को कपड़े से पोंछो।", "estimated_minutes": 2},
]}


def test_hindi_prompt_states_language_and_clean_reply_is_used(
    client: TestClient, caregiver: User, child: Child, db: Session, monkeypatch
):
    provider, texts = _breakdown(client, caregiver, child, db, monkeypatch, "hi", HINDI_REPLY)
    assert "formal, standard Hindi" in provider.system_prompts[0]
    assert "Devanagari" in provider.system_prompts[0]
    assert texts == [s["description"] for s in HINDI_REPLY["steps"]]


def test_hindi_reply_with_latin_letters_is_rejected_and_replaced(
    client: TestClient, caregiver: User, child: Child, db: Session, monkeypatch
):
    bad = {"steps": [dict(s) for s in HINDI_REPLY["steps"]]}
    bad["steps"][1]["description"] = "पेंसिलें box में रखो।"
    provider, texts = _breakdown(client, caregiver, child, db, monkeypatch, "hi", bad)
    assert len(provider.system_prompts) == 2, "rejected once, retried once"
    assert texts == [t for t, _ in fallbacks.breakdown_steps("hi")]


def test_english_prompt_states_language_and_rejects_devanagari(
    client: TestClient, caregiver: User, child: Child, db: Session, monkeypatch
):
    provider, texts = _breakdown(client, caregiver, child, db, monkeypatch, "en", HINDI_REPLY)
    assert "simple, clear English" in provider.system_prompts[0]
    assert texts == [t for t, _ in fallbacks.breakdown_steps("en")]


def test_breakdown_cache_is_per_language():
    a = ai_service.AIService._breakdown_cache_key(1, "t", "d", 8, "", "en")
    b = ai_service.AIService._breakdown_cache_key(1, "t", "d", 8, "", "hi")
    assert a != b


def test_hindi_register_child_uses_tum_and_rejects_aap():
    from app.ai.language import language_instruction, matches
    child = language_instruction("hi", "child")
    assert "तुम" in child and "gender" in child
    assert "आप" in language_instruction("hi", "caregiver")
    assert language_instruction("en", "child") == language_instruction("en", "caregiver")
    assert matches("अपनी किताब खोलो।", "hi", "child")
    assert not matches("अपनी किताब खोलें, आप तैयार हैं।", "hi", "child")
    assert not matches("आपका बैग तैयार करो।", "hi", "child")
    assert matches("आपस में बात करो।", "hi", "child")  # आपस is not आप
    assert matches("आप अपने बच्चे की मदद करें।", "hi", "caregiver")


def test_child_hindi_reply_with_aap_falls_back(monkeypatch):
    """A child-facing Hindi reply addressed with आप is retried, then replaced."""
    from app.services.ai_service import AIService
    calls = []

    class Provider:
        def generate_json(self, *a, **k):
            calls.append(1)
            return {"text": "आप अपना बैग खोलें।"}

    monkeypatch.setattr("app.services.ai_service.get_ai_provider", lambda: Provider())
    monkeypatch.setattr(AIService, "_input_checked", staticmethod(lambda text: True), raising=False)
    out = AIService._generate("test", "system", "user", lambda d: d, lambda d: [d["text"]], "hi", "child")
    assert out is None and len(calls) == 2
