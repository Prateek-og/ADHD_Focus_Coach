"""What your buddy remembers: learning from the Done note, the answers, the caregiver's view, prompts."""

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

import app.guardrails.guardrails_service as guardrails_mod
import app.services.ai_service as ai_service
from app.ai import memories as rules
from app.models.ai_usage_child_daily import AIUsageChildDaily
from app.models.buddy_memory import BuddyMemory, MemorySource
from app.models.child import Child
from app.models.child_text_alert import ChildTextAlert
from app.models.task import Task, TaskStatus
from app.services import memory_store
from tests.conftest import FakeGuardrails, make_auth_header


class ScriptedProvider:
    def __init__(self, reply):
        self.reply = reply
        self.calls = 0
        self.prompts = []

    def generate_json(self, system_prompt, user_prompt):
        self.calls += 1
        self.prompts.append(user_prompt)
        if isinstance(self.reply, Exception):
            raise self.reply
        return self.reply


@pytest.fixture
def scripted(monkeypatch):
    def use(reply):
        provider = ScriptedProvider(reply)
        monkeypatch.setattr(ai_service, "get_ai_provider", lambda: provider)
        return provider
    return use


def _item(kind="likes", en="Likes dinosaurs.", hi="उसे डायनासोर पसंद हैं।"):
    return {"kind": kind, "en": en, "hi": hi}


def _done_task(db: Session, child: Child) -> Task:
    task = Task(child_id=child.id, title="Done task", status=TaskStatus.COMPLETED)
    db.add(task); db.commit()
    return task


def _send(client, child_user, db, child, comment=None, **answers):
    return client.post(f"/tasks/{_done_task(db, child).id}/feedback",
                       json={"comment": comment, **answers},
                       headers=make_auth_header(child_user.clerk_user_id))


def _memories(db, child):
    return db.execute(select(BuddyMemory).where(BuddyMemory.child_id == child.id)).scalars().all()


def _alerts(db):
    return db.execute(select(ChildTextAlert)).scalars().all()


# ------------------------------------------------------------------ validation (no AI)

@pytest.mark.parametrize("item", [
    _item(hi="Use dinosaur पसंद हैं"),                        # Latin letters in Hindi
    _item(en="उसे डायनासोर पसंद हैं।"),                         # Hindi in the English text
    _item(hi="वह डायनासोर पसंद करता है।"),                     # shows the child's gender
    _item(en="Has ADHD and likes dinosaurs."),                 # medical
    _item(hi="उसे दवा के बाद ध्यान लगता है।"),                  # medical (Hindi)
    _item(en="Alex likes dinosaurs."),                         # a name
    _item(en="Likes [link] videos."),                          # a scrub placeholder
    _item(en="Likes " + "very " * 20 + "big dinosaurs."),      # too long
    _item(kind="secret"),                                      # unknown kind
])
def test_items_that_break_a_rule_are_dropped(item):
    assert rules.validate({"memories": [item], "concern": False}, ["alex", "doe"]).memories == []


@pytest.mark.parametrize("hi", [
    "टाइमर के साथ काम करना मदद करता है।",          # the verb is about the timer
    "डायनासोर के खिलौने ध्यान लगाने में मदद करते हैं।",  # ... about the toys
    "उसे काम करते समय गाने सुनना पसंद है।",
])
def test_neutral_hindi_about_things_is_kept(hi):
    assert rules.item_ok(rules.MemoryItem(kind="helps", en="Music helps.", hi=hi))


def test_good_items_are_kept_and_at_most_two():
    result = rules.validate({"memories": [_item(), _item(en="Likes trains.", hi="उसे रेलगाड़ियाँ पसंद हैं।"),
                                          _item(en="Likes cats.", hi="उसे बिल्लियाँ पसंद हैं।")]})
    assert [m.en for m in result.memories] == ["Likes dinosaurs.", "Likes trains."]


def test_concern_keeps_no_items():
    result = rules.validate({"memories": [_item()], "concern": True})
    assert result.concern and result.memories == []


def test_wrong_shape_is_an_error():
    with pytest.raises(ValueError):
        rules.validate({"memories": "dinosaurs"})


def test_answer_texts_follow_the_language_rule():
    from app.ai.language import matches
    for kind, en, hi in rules.ANSWER_MEMORIES.values():
        assert rules.item_ok(rules.MemoryItem(kind=kind, en=en, hi=hi)), en
        assert matches(hi, "hi", "caregiver")


# ------------------------------------------------------------------ learning from the note

def test_a_note_becomes_a_memory_after_the_response(client, child_user, child, db, sent_to_ai):
    r = _send(client, child_user, db, child, "I loved the dinosaur book")
    assert r.status_code == 201 and r.json()["reply"] is None  # the child gets the usual reply
    (memory,) = _memories(db, child)
    assert (memory.kind, memory.text_en, memory.text_hi, memory.source) == (
        "likes", "Likes dinosaurs.", "उसे डायनासोर पसंद हैं।", MemorySource.TYPED)
    assert memory.feedback_id == r.json()["id"]
    usage = db.execute(select(AIUsageChildDaily).where(AIUsageChildDaily.kind == "memory")).scalar_one()
    assert usage.count == 1 and usage.input_tokens == 100


def test_the_childs_name_is_scrubbed_from_the_note(client, child_user, child, db, sent_to_ai):
    _send(client, child_user, db, child, "Alex loves the dinosaur game, call 9876543210")
    assert sent_to_ai, "the note was not sent"
    for text in sent_to_ai:
        assert "Alex" not in text and "9876543210" not in text


def test_a_flagged_note_never_goes_to_gemini(client, child_user, child, db, sent_to_ai):
    _send(client, child_user, db, child, "everyone hates me, I like dinosaurs")
    assert sent_to_ai == []
    assert _memories(db, child) == []


def test_concern_adds_a_worth_a_look_item(client, child_user, child, db, scripted):
    scripted({"memories": [_item()], "concern": True})
    r = _send(client, child_user, db, child, "my tummy feels weird when I go home")
    assert r.json()["reply"] is None  # the AI never answers the child
    (alert,) = _alerts(db)
    assert (alert.level, alert.category, alert.source) == ("watch", "worth_a_look", "ai_check")
    assert alert.text == "my tummy feels weird when I go home"
    assert _memories(db, child) == []


def test_a_refused_note_adds_a_worth_a_look_item(client, child_user, child, db, monkeypatch, scripted):
    provider = scripted({"memories": [_item()], "concern": False})
    monkeypatch.setattr(guardrails_mod, "get_guardrails", lambda: FakeGuardrails(blocked=True))
    r = _send(client, child_user, db, child, "some note the safety check refuses")
    assert r.status_code == 201
    (alert,) = _alerts(db)
    assert (alert.level, alert.source) == ("watch", "safety_rail")
    assert provider.calls == 0


@pytest.mark.parametrize("reply", [RuntimeError("503 overloaded"), {"memories": "bad"}])
def test_gemini_failure_stores_nothing(reply, client, child_user, child, db, scripted):
    scripted(reply)
    assert _send(client, child_user, db, child, "dinosaurs are cool").status_code == 201
    assert _memories(db, child) == [] and _alerts(db) == []


def test_memory_budget(client, child_user, child, db, scripted, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "AI_MEMORY_DAILY_LIMIT", 2)
    provider = scripted({"memories": [], "concern": False})
    for _ in range(3):
        _send(client, child_user, db, child, "it was fine")
    assert provider.calls == 2


def test_repeats_are_merged_and_twenty_kept(db, child):
    item = rules.MemoryItem(kind="likes", en="Likes dinosaurs.", hi="उसे डायनासोर पसंद हैं।")
    memory_store.add_typed(db, child.id, [item], None)
    memory_store.add_typed(db, child.id, [rules.MemoryItem(kind="likes", en="Likes dinosaurs a lot",
                                                           hi="उसे डायनासोर पसंद हैं।")], None)
    memory_store.add_typed(db, child.id, [rules.MemoryItem(kind="hard_for", en="Likes dinosaurs.",
                                                           hi="उसे डायनासोर पसंद हैं।")], None)
    assert len(_memories(db, child)) == 2  # merged within a kind only
    animals = ["cats", "bats", "owls", "frogs", "goats", "ducks", "bees", "crabs", "seals", "wolves",
               "foxes", "deer", "yaks", "lions", "moles", "newts", "rats", "eels", "hens", "pigs",
               "cows", "ants", "emus", "koalas", "pandas"]
    for animal in animals:
        memory_store.add_typed(db, child.id, [rules.MemoryItem(
            kind="likes", en=f"Likes {animal}.", hi="उसे जानवर पसंद हैं।")], None)
    db.commit()
    kept = memory_store.memories_for_child(db, child.id)
    assert len(kept) == 20
    # Similar-looking items were not merged ("cats", "bats"), and the oldest dropped off.
    assert {m.text_en for m in kept} == {f"Likes {a}." for a in animals[-20:]}


# ------------------------------------------------------------------ from the answers

def test_answers_become_memories_and_come_back(client, caregiver, child_user, child, db):
    _send(client, child_user, db, child, helped_by="TIMER")
    assert _memories(db, child) == []  # once is not a pattern
    _send(client, child_user, db, child, helped_by="TIMER")
    (memory,) = _memories(db, child)
    assert (memory.source, memory.code) == (MemorySource.ANSWERS, "TIMER")

    h = make_auth_header(caregiver.clerk_user_id)
    assert client.delete(f"/children/{child.id}/memories/{memory.id}", headers=h).status_code == 204
    assert _memories(db, child) == []
    _send(client, child_user, db, child, task_difficulty="JUST_OKAY")
    assert [m.code for m in _memories(db, child)] == ["TIMER"]  # the answers still show it


def test_answer_memories_follow_the_pattern(client, child_user, child, db):
    for _ in range(2):
        _send(client, child_user, db, child, helped_by="TIMER")
    for _ in range(10):  # TIMER drops out of the last 10 answers
        _send(client, child_user, db, child, helped_by="QUIET_SPACE")
    assert [m.code for m in _memories(db, child)] == ["QUIET_SPACE"]


# ------------------------------------------------------------------ the caregiver's view

def test_caregiver_reads_memories_in_their_language(client, caregiver, child_user, child, db):
    _send(client, child_user, db, child, "dinosaurs!")
    h = make_auth_header(caregiver.clerk_user_id)
    body = client.get(f"/children/{child.id}/memories", headers=h).json()
    assert [i["text"] for i in body["items"]] == ["Likes dinosaurs."]
    assert body["items"][0]["source"] == "typed" and body["step_size"] == "normal"
    caregiver.language = "hi"; db.commit()
    body = client.get(f"/children/{child.id}/memories", headers=h).json()
    assert [i["text"] for i in body["items"]] == ["उसे डायनासोर पसंद हैं।"]


def test_forget_everything_and_access(client, caregiver, caregiver2, child_user, child, db):
    _send(client, child_user, db, child, "dinosaurs!")
    memory_id = _memories(db, child)[0].id
    kid = make_auth_header(child_user.clerk_user_id)
    other = make_auth_header(caregiver2.clerk_user_id)
    assert client.get(f"/children/{child.id}/memories", headers=kid).status_code == 403
    assert client.delete(f"/children/{child.id}/memories", headers=kid).status_code == 403
    assert client.get(f"/children/{child.id}/memories", headers=other).status_code == 404
    assert client.delete(f"/children/{child.id}/memories/{memory_id}", headers=other).status_code == 404
    h = make_auth_header(caregiver.clerk_user_id)
    assert client.delete(f"/children/{child.id}/memories/99999", headers=h).status_code == 404
    assert client.delete(f"/children/{child.id}/memories", headers=h).status_code == 204
    assert _memories(db, child) == []


def test_export_includes_memories(client, caregiver, child_user, child, db):
    _send(client, child_user, db, child, "dinosaurs!")
    body = client.get(f"/children/{child.id}/export", headers=make_auth_header(caregiver.clerk_user_id)).json()
    assert [(m["text_en"], m["text_hi"], m["source"]) for m in body["memories"]] == [
        ("Likes dinosaurs.", "उसे डायनासोर पसंद हैं।", "typed")]


# ------------------------------------------------------------------ use in prompts

def _breakdown(client, caregiver, db, child):
    task = Task(child_id=child.id, title="Tidy the desk", status=TaskStatus.PENDING)
    db.add(task); db.commit()
    return client.post(f"/tasks/{task.id}/breakdown", headers=make_auth_header(caregiver.clerk_user_id))


def test_memories_and_step_size_go_into_the_breakdown_prompt(client, caregiver, child_user, child, db, sent_to_ai):
    _send(client, child_user, db, child, "dinosaurs!", task_difficulty="VERY_DIFFICULT")
    _send(client, child_user, db, child, task_difficulty="A_LITTLE_DIFFICULT")
    sent_to_ai.clear()
    assert _breakdown(client, caregiver, db, child).status_code in (200, 201)
    prompt = next(t for t in sent_to_ai if "Step size:" in t)
    assert "What we know about this child: Likes dinosaurs" in prompt
    assert rules.STEP_SIZE["smaller"] in prompt

    # A deleted memory is gone from the next prompt.
    client.delete(f"/children/{child.id}/memories", headers=make_auth_header(caregiver.clerk_user_id))
    sent_to_ai.clear()
    _breakdown(client, caregiver, db, child)
    prompt = next(t for t in sent_to_ai if "Step size:" in t)
    assert "dinosaurs" not in prompt.lower()
    assert "What we know about this child: nothing yet" in prompt


@pytest.mark.parametrize("answers, hint", [
    ([], "normal"),
    (["VERY_DIFFICULT"], "normal"),
    (["VERY_DIFFICULT", "SUPER_EASY", "A_LITTLE_DIFFICULT"], "smaller"),
    (["SUPER_EASY", "A_LITTLE_EASY"], "normal"),
    (["SUPER_EASY", "A_LITTLE_EASY", "SUPER_EASY"], "bigger"),
    (["VERY_DIFFICULT", "SUPER_EASY", "A_LITTLE_EASY", "SUPER_EASY"], "bigger"),  # only the last 3 count
])
def test_step_size_hint(answers, hint, client, child_user, child, db):
    for answer in answers:
        _send(client, child_user, db, child, task_difficulty=answer)
    assert memory_store.step_size_hint(db, child.id) == hint


def test_the_cache_key_changes_with_memories_and_step_size():
    key = ai_service.AIService._breakdown_cache_key
    base = key(1, "t", "", "6 to 8", "", "en", "normal")
    assert base != key(1, "t", "", "6 to 8", "Likes dinosaurs", "en", "normal")
    assert base != key(1, "t", "", "6 to 8", "", "en", "smaller")
