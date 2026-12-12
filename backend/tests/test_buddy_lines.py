"""Buddy's lines for each moment: GET /tasks/{id}/buddy-lines and /buddy/today."""

from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

import app.guardrails.guardrails_service as gs
from app.ai import buddy_lines, circuit, fallbacks
from app.models.buddy_line_pack import BuddyLinePack
from app.models.child import Child
from app.models.feedback import Feedback
from app.models.task import Task, TaskStatus
from app.models.task_step import TaskStep, TaskStepStatus
from app.models.user import User
from app.services import ai_service
from tests.conftest import AI_BUDDY_LINES, FakeGuardrails, RecordingGuardrails, ai_line_pack, make_auth_header


class ScriptedProvider:
    """Returns the given replies in turn and counts calls."""

    def __init__(self, *replies):
        self.replies = list(replies)
        self.calls = 0

    def generate_json(self, system_prompt, user_prompt):
        self.calls += 1
        reply = self.replies[min(self.calls, len(self.replies)) - 1]
        if isinstance(reply, Exception):
            raise reply
        return reply


@pytest.fixture
def scripted(monkeypatch):
    def use(*replies):
        provider = ScriptedProvider(*replies)
        monkeypatch.setattr(ai_service, "get_ai_provider", lambda: provider)
        return provider
    return use


def _task(db: Session, child: Child, **kw) -> Task:
    task = Task(child_id=child.id, title="Pack school bag", safety_status="passed", **kw)
    db.add(task); db.commit()
    db.add(TaskStep(task_id=task.id, position=1, description="Put the books in", estimated_minutes=2,
                    status=TaskStepStatus.PENDING))
    db.commit()
    return task


def _get(client, child_user, task):
    return client.get(f"/tasks/{task.id}/buddy-lines", headers=make_auth_header(child_user.clerk_user_id))


def _texts(body, source=None):
    return [line["text"] for lines in body["lines"].values() for line in lines
            if source is None or line["source"] == source]


def _fallback_texts(language):
    return [t for lines in fallbacks.BUDDY_LINES[language].values() for t, _ in lines]


# ------------------------------------------------------------------ the pack

def test_ai_pack_has_three_lines_per_moment_with_allowed_moods(client, child_user, child, db, scripted):
    provider = scripted(ai_line_pack("en"))
    body = _get(client, child_user, _task(db, child)).json()
    assert body["source"] == "ai" and body["language"] == "en"
    assert set(body["lines"]) == set(buddy_lines.MOMENTS)
    for name, lines in body["lines"].items():
        assert len(lines) == 3
        assert all(line["mood"] in buddy_lines.MOMENTS[name].allowed for line in lines)
        assert all(line["source"] == "ai" for line in lines)
    assert provider.calls == 1


def test_stored_pack_is_reused_without_a_new_call(client, child_user, child, db, scripted):
    provider = scripted(ai_line_pack("en"))
    task = _task(db, child)
    first = _get(client, child_user, task).json()
    second = _get(client, child_user, task).json()
    assert first["lines"] == second["lines"]
    assert provider.calls == 1
    assert db.execute(select(func.count(BuddyLinePack.id))).scalar_one() == 1


def test_language_change_makes_a_new_pack(client, child_user, child, db, scripted):
    scripted(ai_line_pack("en"))
    task = _task(db, child)
    _get(client, child_user, task)
    child.language = "hi"; db.commit()
    scripted(ai_line_pack("hi"))
    body = _get(client, child_user, task).json()
    assert body["language"] == "hi"
    assert _texts(body) == [t for lines in AI_BUDDY_LINES["hi"].values() for t, _ in lines]


def test_wrong_mood_becomes_the_default_and_the_line_stays(client, child_user, child, db, scripted):
    pack = ai_line_pack("en")
    pack["break"][0]["mood"] = 3      # celebrate is not allowed for a break
    pack["task_done"][0]["mood"] = 99  # not a mood at all
    pack["step_done"][0]["mood"] = "x"
    scripted(pack)
    lines = _get(client, child_user, _task(db, child)).json()["lines"]
    assert (lines["break"][0]["text"], lines["break"][0]["mood"]) == ("Breathe in, breathe out.", 6)
    assert lines["task_done"][0]["mood"] == 3
    assert lines["step_done"][0]["mood"] == 2


BAD_HINDI_LINES = [
    "Chalo! Ek step karo!",           # Hinglish
    "बहुत बढ़िया! Next step करो।",     # Latin letters in Hindi
    "आप बहुत अच्छा कर रहे हैं।",        # आप for the child
    "अब अगला कदम शुरू करें।",           # polite verb form
    "क्या तुम तैयार हो?",               # a question
    "शाबाश! 🎉",                       # emoji
    "शाबाश " + "बहुत " * 30,            # too long
]


@pytest.mark.parametrize("bad", BAD_HINDI_LINES)
def test_a_bad_line_is_dropped_and_never_shown(bad, client, child_user, child, db, scripted):
    child.language = "hi"; db.commit()
    pack = ai_line_pack("hi")
    pack["task_start"][0]["text"] = bad
    scripted(pack)
    body = _get(client, child_user, _task(db, child)).json()
    assert bad not in _texts(body)
    assert len(body["lines"]["task_start"]) >= 2
    assert all(len(lines) == 3 for lines in body["lines"].values())


def test_moment_with_too_few_good_lines_is_filled_from_the_fallback(client, child_user, child, db, scripted):
    child.language = "hi"; db.commit()
    pack = ai_line_pack("hi")
    pack["break"] = [{"text": "Take a break!", "mood": 6}, {"text": "Relax karo", "mood": 6},
                     {"text": "थोड़ा पानी पियो।", "mood": 6}]
    scripted(pack)
    lines = _get(client, child_user, _task(db, child)).json()["lines"]["break"]
    assert [line["source"] for line in lines] == ["ai", "fallback", "fallback"]
    assert lines[0]["text"] == "थोड़ा पानी पियो।"
    assert lines[1]["text"] in _fallback_texts("hi")


def test_mostly_wrong_language_is_retried_then_accepted(client, child_user, child, db, scripted):
    child.language = "hi"; db.commit()
    english = ai_line_pack("en")
    provider = scripted(english, ai_line_pack("hi"))
    body = _get(client, child_user, _task(db, child)).json()
    assert provider.calls == 2
    assert body["source"] == "ai"
    assert not any(ch.isascii() and ch.isalpha() for t in _texts(body) for ch in t)


def test_wrong_language_twice_gives_the_fallback(client, child_user, child, db, scripted):
    child.language = "hi"; db.commit()
    provider = scripted(ai_line_pack("en"))
    body = _get(client, child_user, _task(db, child)).json()
    assert provider.calls == 2
    assert body["source"] == "fallback"
    assert _texts(body) == _fallback_texts("hi")
    assert db.execute(select(func.count(BuddyLinePack.id))).scalar_one() == 0


@pytest.mark.parametrize("reply", [ConnectionError("gemini down"), TimeoutError("slow"),
                                   {"nonsense": True}, ["not", "a", "dict"]])
def test_failure_gives_the_fallback_and_nothing_is_stored(reply, client, child_user, child, db, scripted):
    scripted(reply)
    r = _get(client, child_user, _task(db, child))
    assert r.status_code == 200
    assert r.json()["source"] == "fallback"
    assert _texts(r.json()) == _fallback_texts("en")
    assert db.execute(select(func.count(BuddyLinePack.id))).scalar_one() == 0


def test_output_safety_block_gives_the_fallback(client, child_user, child, db, scripted, monkeypatch):
    class _BlockOutput:
        def check(self, messages, rail_types):
            return FakeGuardrails(blocked=messages[0]["role"] == "assistant").check(messages, rail_types)
    monkeypatch.setattr(gs, "get_guardrails", lambda: _BlockOutput())
    scripted(ai_line_pack("en"))
    assert _get(client, child_user, _task(db, child)).json()["source"] == "fallback"


def test_open_circuit_means_no_call(client, child_user, child, db, scripted):
    provider = scripted(ai_line_pack("en"))
    for t in range(circuit.FAILURES):
        circuit.record_failure()
    assert _get(client, child_user, _task(db, child)).json()["source"] == "fallback"
    assert provider.calls == 0


def test_daily_budget(client, child_user, child, db, scripted, monkeypatch):
    monkeypatch.setattr(ai_service.settings, "AI_BUDDY_LINES_DAILY_LIMIT", 1)
    provider = scripted(ai_line_pack("en"))
    assert _get(client, child_user, _task(db, child)).json()["source"] == "ai"
    assert _get(client, child_user, _task(db, child)).json()["source"] == "fallback"
    assert provider.calls == 1


@pytest.mark.parametrize("status", ["pending", "held"])
def test_no_ai_while_the_task_safety_check_is_open(status, client, child_user, child, db, scripted):
    provider = scripted(ai_line_pack("en"))
    r = _get(client, child_user, _task_with_status(db, child, status))
    if status == "held":
        assert r.status_code == 404  # hidden from the child
    else:
        assert r.json()["source"] == "fallback"
    assert provider.calls == 0


def _task_with_status(db, child, status):
    task = _task(db, child)
    task.safety_status = status
    db.commit()
    return task


def test_manual_steps_are_safety_checked_first(client, child_user, child, db, monkeypatch):
    seen: list[str] = []
    monkeypatch.setattr(gs, "get_guardrails", lambda: RecordingGuardrails(seen))
    task = _task(db, child, steps_source="manual")
    assert _get(client, child_user, task).json()["source"] == "ai"
    assert any("Put the books in" in text for text in seen[:1])  # input check came first

    seen.clear()
    ai_task = _task(db, child, steps_source="ai")
    _get(client, child_user, ai_task)
    assert not any("Put the books in" in text and "Task:" in text for text in seen)


def test_access(client, caregiver, child_user, child_user2, child, child2, db):
    task = _task(db, child)
    assert client.get(f"/tasks/{task.id}/buddy-lines",
                      headers=make_auth_header(caregiver.clerk_user_id)).status_code == 403
    assert client.get(f"/tasks/{task.id}/buddy-lines",
                      headers=make_auth_header(child_user2.clerk_user_id)).status_code == 404


# ------------------------------------------------------------------ hard task / hard day

def _hard_cases(db, child):
    return {
        "easy": dict(),
        "2 stuck": dict(refinement_count=1, decomposition_count=1),
        "1 stuck": dict(decomposition_count=1),
        "all breaks": dict(breaks_used=3),
        "answer hard": dict(answer="VERY_DIFFICULT"),
        "answer a little hard": dict(answer="A_LITTLE_DIFFICULT"),
        "answer easy": dict(answer="SUPER_EASY"),
    }


@pytest.mark.parametrize("case, hard", [("easy", False), ("2 stuck", True), ("1 stuck", False),
                                        ("all breaks", True), ("answer hard", True),
                                        ("answer a little hard", True), ("answer easy", False)])
def test_task_was_hard(case, hard, client, child_user, child, db):
    kw = dict(_hard_cases(db, child)[case])
    answer = kw.pop("answer", None)
    task = _task(db, child, **kw)
    if answer:
        db.add(Feedback(child_id=child.id, task_id=task.id, task_difficulty=answer)); db.commit()
    assert _get(client, child_user, task).json()["task_was_hard"] is hard


def test_buddy_today_hard_day_needs_two_hard_tasks(client, child_user, child, db):
    h = make_auth_header(child_user.clerk_user_id)
    now = datetime.now(timezone.utc)
    assert client.get("/buddy/today", headers=h).json() == {"hard_day": False, "line": None}
    for _ in range(2):
        task = _task(db, child, status=TaskStatus.COMPLETED, completed_at=now, breaks_used=3)
        assert task.status == TaskStatus.COMPLETED
    body = client.get("/buddy/today", headers=h).json()
    assert body["hard_day"] is True
    assert body["line"]["text"] in _fallback_texts("en")
    assert body["line"]["mood"] in buddy_lines.MOMENTS["hard_day"].allowed


def test_buddy_today_is_for_children_only(client, caregiver):
    assert client.get("/buddy/today", headers=make_auth_header(caregiver.clerk_user_id)).status_code == 403
