"""The caregiver's weekly notes: stats without AI, template notes, Gemini in the background."""

from datetime import date, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

import app.services.ai_service as ai_service
from app.ai import insights as rules
from app.ai.language import matches
from app.models.caregiver_insight import CaregiverInsight
from app.models.child import Child
from app.models.feedback import Feedback
from app.models.task import Task, TaskStatus
from app.models.task_step import TaskStep, TaskStepStatus
from app.services import insight_service
from tests.conftest import make_auth_header


class ScriptedProvider:
    def __init__(self, reply):
        self.reply, self.calls = reply, 0

    def generate_json(self, system_prompt, user_prompt):
        self.calls += 1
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


@pytest.fixture
def this_week(monkeypatch):
    """Today is Wednesday 2026-12-09 in India; the week began Monday 2026-12-07."""
    monkeypatch.setattr(insight_service, "india_today", lambda: date(2026, 12, 9))
    return date(2026, 12, 7)


def _finished(db: Session, child: Child, when: datetime, title="Secret maths homework", **kw) -> Task:
    task = Task(child_id=child.id, title=title, status=TaskStatus.COMPLETED, completed_at=when,
                last_activity_at=when, **kw)
    db.add(task); db.commit()
    db.add(TaskStep(task_id=task.id, position=1, description="Open the book", estimated_minutes=2,
                    status=TaskStepStatus.COMPLETED))
    db.commit()
    return task


def _get(client, caregiver, child):
    return client.get(f"/children/{child.id}/insights", headers=make_auth_header(caregiver.clerk_user_id))


# ------------------------------------------------------------------ the week and the numbers

@pytest.mark.parametrize("today, monday", [
    (date(2026, 12, 7), date(2026, 12, 7)),
    (date(2026, 12, 13), date(2026, 12, 7)),
    (date(2026, 12, 14), date(2026, 12, 14)),
])
def test_week_starts_on_monday(today, monday):
    assert insight_service.week_start(today) == monday


def test_weekly_stats(db, child, this_week):
    # 08:00 UTC = 13:30 India (afternoon); 02:00 UTC = 07:30 India (morning).
    _finished(db, child, datetime(2026, 12, 7, 8, 0), refinement_count=1, decomposition_count=1, breaks_used=2)
    _finished(db, child, datetime(2026, 12, 8, 2, 0))
    _finished(db, child, datetime(2026, 12, 9, 2, 0))
    # Sunday 20:00 UTC = Monday 01:30 India: belongs to this week.
    _finished(db, child, datetime(2026, 12, 6, 20, 0))
    # Sunday 18:00 UTC = Sunday 23:30 India: last week.
    _finished(db, child, datetime(2026, 12, 6, 18, 0))
    db.add(Task(child_id=child.id, title="Later", status=TaskStatus.PENDING,
                created_at=datetime(2026, 12, 8)))
    db.add(Task(child_id=child.id, title="Cancelled", status=TaskStatus.CANCELLED))
    db.commit()
    task = db.execute(select(Task).where(Task.completed_at == datetime(2026, 12, 8, 2, 0))).scalar_one()
    db.add(Feedback(child_id=child.id, task_id=task.id, task_difficulty="VERY_DIFFICULT",
                    created_at=datetime(2026, 12, 8, 3, 0)))
    db.commit()

    stats = insight_service.weekly_stats(db, child, this_week)
    assert stats == {
        "tasks_finished": 4,
        "tasks_waiting": 1,
        "steps_done": 4,
        "hard_tasks": 2,  # 2 stuck presses, and a Very hard answer
        "made_simpler": 1,
        "split": 1,
        "breaks": 2,
        "difficulty": {"VERY_DIFFICULT": 1},
        "time_of_day": {"afternoon": 1, "morning": 2, "night": 1},
        "streak": 4,  # Sunday (India) to Wednesday
    }


# ------------------------------------------------------------------ template notes

@pytest.mark.parametrize("language", ["en", "hi"])
@pytest.mark.parametrize("stats, step_size", [
    (dict(tasks_finished=0, hard_tasks=0, made_simpler=0, split=0, time_of_day={}, streak=0), "normal"),
    (dict(tasks_finished=1, hard_tasks=1, made_simpler=1, split=0, time_of_day={"night": 1}, streak=1), "smaller"),
    (dict(tasks_finished=5, hard_tasks=0, made_simpler=2, split=1, time_of_day={"evening": 3, "morning": 2},
          streak=3), "bigger"),
    (dict(tasks_finished=3, hard_tasks=2, made_simpler=0, split=0, time_of_day={"afternoon": 3}, streak=2),
     "normal"),
])
def test_template_notes_follow_the_language_rule(stats, step_size, language):
    notes = rules.template_notes(stats, step_size, language)
    assert 1 <= len(notes) <= 4
    for note in notes:
        assert matches(note, language, "caregiver"), note


# ------------------------------------------------------------------ the route

def test_first_visit_shows_template_then_gemini_notes(client, caregiver, child, db, this_week, sent_to_ai):
    _finished(db, child, datetime(2026, 12, 8, 2, 0))
    first = _get(client, caregiver, child).json()
    assert first["source"] == "template" and first["week_start"] == "2026-12-07"
    assert first["notes"][0] == "1 task was finished this week."
    assert first["stats"]["tasks_finished"] == 1
    # The background job ran: the next visit shows Gemini's notes.
    second = _get(client, caregiver, child).json()
    assert second["source"] == "ai"
    assert second["notes"] == ["Good progress this week.", "Try short breaks next week."]


def test_only_numbers_go_to_gemini(client, caregiver, child_user, child, db, this_week, sent_to_ai):
    task = _finished(db, child, datetime(2026, 12, 8, 2, 0))
    db.add(Feedback(child_id=child.id, task_id=task.id, task_difficulty="JUST_OKAY",
                    comment="my friend Priya helped me", created_at=datetime(2026, 12, 8, 3, 0)))
    db.commit()
    _get(client, caregiver, child)
    prompt = next(t for t in sent_to_ai if "This week's numbers" in t)
    for private in ("Secret maths", "Priya", "Alex", "Doe", "Open the book"):
        assert all(private not in t for t in sent_to_ai), private
    assert '"tasks_finished": 1' in prompt


def test_hindi_for_a_caregiver_reading_hindi(client, caregiver, child, db, this_week):
    caregiver.language = "hi"; db.commit()
    _finished(db, child, datetime(2026, 12, 8, 2, 0))
    first = _get(client, caregiver, child).json()
    assert first["language"] == "hi" and first["notes"][0] == "इस हफ़्ते 1 काम पूरा हुआ।"
    assert _get(client, caregiver, child).json()["notes"] == ["इस हफ़्ते अच्छी प्रगति हुई।",
                                                             "अगले हफ़्ते छोटे ब्रेक आज़माएँ।"]


def test_no_activity_no_ai(client, caregiver, child, db, this_week, sent_to_ai):
    body = _get(client, caregiver, child).json()
    assert body["notes"] == ["No tasks were finished yet this week."]
    _get(client, caregiver, child)
    assert sent_to_ai == []


@pytest.mark.parametrize("reply", [
    {"notes": ["Your child may have ADHD symptoms.", "Good week."]},          # medical, then too few
    {"notes": ["Alex did well.", "Good week."]},                               # the name
    {"notes": ["Better than other children.", "Good week."]},                  # comparison
    {"notes": ["इस हफ़्ते अच्छा रहा।", "आगे भी ऐसा ही करें।"]},                     # Hindi to an English reader
    {"notes": "Good week."},                                                   # wrong shape
    RuntimeError("503 overloaded"),
])
def test_bad_or_missing_ai_notes_keep_the_template(reply, client, caregiver, child, db, this_week, scripted):
    scripted(reply)
    _finished(db, child, datetime(2026, 12, 8, 2, 0))
    _get(client, caregiver, child)
    body = _get(client, caregiver, child).json()
    assert body["source"] == "template"
    assert body["notes"][0] == "1 task was finished this week."


def test_template_follows_new_data_and_a_failed_try_is_not_counted(client, caregiver, child, db, this_week,
                                                                    scripted):
    provider = scripted(RuntimeError("503 overloaded"))
    _finished(db, child, datetime(2026, 12, 8, 2, 0))
    _get(client, caregiver, child)
    calls = provider.calls
    assert calls >= 1
    _finished(db, child, datetime(2026, 12, 9, 2, 0))
    body = _get(client, caregiver, child).json()
    assert body["notes"][0] == "2 tasks were finished this week."  # template notes follow at once
    assert provider.calls > calls  # Gemini made no notes, so it may try again


def test_one_generation_a_day(client, caregiver, child, db, this_week, scripted):
    provider = scripted({"notes": ["Good progress this week.", "Try short breaks next week."]})
    _finished(db, child, datetime(2026, 12, 8, 2, 0))
    _get(client, caregiver, child)
    assert provider.calls == 1
    _finished(db, child, datetime(2026, 12, 9, 2, 0))
    row = db.execute(select(CaregiverInsight)).scalar_one()
    row.updated_at = datetime.utcnow() - timedelta(hours=25); db.commit()
    _get(client, caregiver, child)
    assert provider.calls == 1  # older than a day and new data, but today's 1 is used


def test_ai_notes_are_kept_for_24_hours(client, caregiver, child, db, this_week, scripted, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "AI_INSIGHT_DAILY_LIMIT", 5)
    provider = scripted({"notes": ["Good progress this week.", "Try short breaks next week."]})
    _finished(db, child, datetime(2026, 12, 8, 2, 0))
    _get(client, caregiver, child)
    _get(client, caregiver, child)
    assert provider.calls == 1
    _finished(db, child, datetime(2026, 12, 9, 2, 0))
    assert _get(client, caregiver, child).json()["source"] == "ai"
    assert provider.calls == 1  # data changed, but the notes are less than a day old
    row = db.execute(select(CaregiverInsight)).scalar_one()
    row.updated_at = datetime.utcnow() - timedelta(hours=25); db.commit()
    _get(client, caregiver, child)
    assert provider.calls == 2


def test_insight_access(client, caregiver2, child_user, child):
    assert _get(client, caregiver2, child).status_code == 404
    r = client.get(f"/children/{child.id}/insights", headers=make_auth_header(child_user.clerk_user_id))
    assert r.status_code == 403
