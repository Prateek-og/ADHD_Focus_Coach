"""AI language rule: English or formal Hindi (Devanagari) only.

Every prompt states the language; Hindi replies with Latin letters (and
English replies with Devanagari) are rejected, retried once, then replaced
by the fixed fallback lines in the same language."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.ai import fallbacks, language
from app.ai import language as language_mod
from app.models.child import Child
from app.models.task import FocusState, Task
from app.models.task_step import TaskStep, TaskStepStatus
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


@pytest.mark.parametrize("text", [
    "अपना गृहकार्य करें।", "उत्तर कॉपी में लिखें।", "पाठ को धीरे-धीरे पढ़ें।",
    "पाठ को पढ\u093cें।", "पाठ को प\u095dें।",   # both ways to store ढ़
    "मेज़ के पास जाएँ।", "मेज़ के पास जाएं।", "एक चित्र बनायें।", "गहरी साँस लें।",
    "अपना नाम लिखिए।", "काम शुरू कीजिए।", "यहाँ आइए।", "बस्ता बंद कर दें",
    "जब काम पूरा हो जाए तो पानी पिएँ।", "जब घंटी बजे, किताब बंद करें।",
])
def test_polite_verbs_are_rejected_for_the_child_only(text):
    assert not language.matches(text, "hi", "child")
    assert language.matches(text, "hi", "caregiver")


@pytest.mark.parametrize("text", [
    "अपनी किताबें और पेंसिलें बस्ते में रखो।", "सारी चीज़ें मेज़ पर रखो।",
    "आँखें बंद करो और तीन साँसें लो।", "पाँच रेखाएँ और दो संख्याएँ लिखो।",
    "तुम्हें क्या चाहिए, इसलिए सूची बनाओ।", "इस काम के लिए पानी लाओ।",
    "चित्र में गाड़ी के पहिए रंगो।", "दिए गए प्रश्न हल करो।", "अपनी भूलें सुधारो।",
    "चित्र में गायें गिनो।", "उन्हें डिब्बे में रखो।", "किताबें ऐसे रखो ताकि वे सीधी रहें।",
    "जब सब खिलौने डिब्बे में आ जाएँ, तो ढक्कन लगाओ।",
])
def test_plural_nouns_and_similar_words_are_not_polite_verbs(text):
    assert language.matches(text, "hi", "child")


def test_child_prompt_forbids_polite_verbs():
    assert "Never use polite verb forms" in language.language_instruction("hi", "child")
    assert "Never use polite verb forms" not in language.language_instruction("hi", "caregiver")


def _generate_with(monkeypatch, replies, seconds=0):
    """Run _generate against fixed replies; returns (result, number of AI calls)."""
    calls, clock = [], [0.0]

    class Provider:
        def generate_json(self, *a, **k):
            calls.append(1)
            clock[0] += seconds
            return {"text": replies[len(calls) - 1]}

    monkeypatch.setattr(ai_service.time, "monotonic", lambda: clock[0])
    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: Provider())
    out = ai_service.AIService._generate(
        "test", "system", "user", lambda d: d, lambda d: [d["text"]], "hi", "child")
    return out, len(calls)


def test_polite_reply_is_retried_once_even_when_slow(monkeypatch):
    out, calls = _generate_with(monkeypatch, ["किताब खोलें।", "किताब खोलो।"], seconds=8)
    assert out == {"text": "किताब खोलो।"} and calls == 2


def test_two_polite_replies_use_the_fallback(monkeypatch):
    assert _generate_with(monkeypatch, ["किताब खोलें।", "किताब खोलिए।"]) == (None, 2)


def test_refine_fallback_still_prefixes_a_politely_written_step(
    client: TestClient, child_user: User, child: Child, db: Session, monkeypatch
):
    """The caregiver may have typed the step with करें; "I'm stuck" must still help."""
    class Broken:
        def generate_json(self, *a, **k):
            raise ConnectionError("down")

    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: Broken())
    monkeypatch.setattr(ai_service, "child_language", lambda child: "hi")
    task = Task(child_id=child.id, title="गृहकार्य", focus_state=FocusState.ACTIVE, current_step_position=1)
    db.add(task); db.commit()
    step = TaskStep(task_id=task.id, position=1, description="पाठ पढ़ें।",
                    estimated_minutes=3, status=TaskStepStatus.IN_PROGRESS)
    db.add(step); db.commit()
    r = client.post(f"/tasks/{task.id}/steps/{step.id}/stuck",
                    json={"reason": "TOO_HARD", "expected_step_position": 1},
                    headers=make_auth_header(child_user.clerk_user_id))
    assert r.json()["updated_step"]["description"] == fallbacks.refine_prefix("hi") + "पाठ पढ़ें।"


@pytest.mark.parametrize("text, language", [
    ("इस सप्ताह 22 चरण सफलताપూర్వਕ पूरे किए।", "hi"),  # Gujarati, Telugu, Tamil, Gurmukhi letters (real reply)
    ("আজ কাজ শেষ हुआ।", "hi"),                          # Bengali
    ("Твой шаг is done.", "en"),                          # Cyrillic
    ("Well done 做得好", "en"),
])
def test_letters_of_other_scripts_are_rejected(text, language):
    assert not language_mod.matches(text, language)


@pytest.mark.parametrize("text, language", [
    ("बहुत बढ़िया! 3 कदम पूरे। ✨", "hi"),
    ("“अच्छा” — शाबाश।", "hi"),
    ("Great job — 3 steps done! ✨", "en"),
    ("Café time, naïve fox.", "en"),
])
def test_digits_punctuation_and_emoji_are_fine(text, language):
    assert language_mod.matches(text, language)
