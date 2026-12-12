"""Per-child daily AI budget (India days), token counts and the Gemini circuit breaker."""

from datetime import date, datetime, timezone

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai import circuit, fallbacks
from app.models.ai_usage_child_daily import AIUsageChildDaily
from app.models.ai_usage_daily import AIUsageDaily
from app.models.child import Child
from app.models.task import FocusState, Task
from app.models.task_step import TaskStep, TaskStepStatus
from app.models.user import User
from app.services import ai_budget, ai_service
from tests.conftest import RecordingProvider, make_auth_header


class _CountingProvider(RecordingProvider):
    calls = 0

    def generate_json(self, system_prompt, user_prompt):
        _CountingProvider.calls += 1
        return super().generate_json(system_prompt, user_prompt)


class _BrokenProvider:
    calls = 0

    def generate_json(self, system_prompt, user_prompt):
        _BrokenProvider.calls += 1
        raise ConnectionError("gemini down")


def _stuck_task(db: Session, child: Child, n: int = 1) -> list[tuple[Task, TaskStep]]:
    pairs = []
    for i in range(n):
        task = Task(child_id=child.id, title=f"Task {i}", focus_state=FocusState.ACTIVE,
                    current_step_position=1, safety_status="passed")
        db.add(task); db.commit()
        step = TaskStep(task_id=task.id, position=1, description="Pack your school bag",
                        estimated_minutes=4, status=TaskStepStatus.IN_PROGRESS)
        db.add(step); db.commit()
        pairs.append((task, step))
    return pairs


def _stuck(client, child_user, task, step):
    return client.post(f"/tasks/{task.id}/steps/{step.id}/stuck",
                       json={"reason": "TOO_HARD", "expected_step_position": 1},
                       headers=make_auth_header(child_user.clerk_user_id))


def test_india_day_changes_at_midnight_ist(monkeypatch):
    class _Clock(datetime):
        now_value = datetime(2026, 12, 12, 18, 29, tzinfo=timezone.utc)  # 23:59 IST

        @classmethod
        def now(cls, tz=None):
            return cls.now_value

    monkeypatch.setattr(ai_budget, "datetime", _Clock)
    assert ai_budget.india_today() == date(2026, 12, 12)
    _Clock.now_value = datetime(2026, 12, 12, 18, 31, tzinfo=timezone.utc)  # 00:01 IST
    assert ai_budget.india_today() == date(2026, 12, 13)


def test_stuck_limit_gives_fallback_without_calling_gemini(
    client: TestClient, child_user: User, child: Child, db: Session, monkeypatch
):
    monkeypatch.setattr(ai_service.settings, "AI_STUCK_DAILY_LIMIT", 1)
    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: _CountingProvider())
    _CountingProvider.calls = 0
    (t1, s1), (t2, s2) = _stuck_task(db, child, 2)

    first = _stuck(client, child_user, t1, s1)
    assert first.status_code == 200
    assert first.json()["updated_step"]["description"] == "Try one small, clear part of the step"
    assert _CountingProvider.calls == 1

    second = _stuck(client, child_user, t2, s2)
    assert second.status_code == 200
    assert second.json()["updated_step"]["description"] == (
        fallbacks.refine_prefix("en") + "Pack your school bag"
    )
    assert _CountingProvider.calls == 1  # no AI call over the limit

    row = db.execute(select(AIUsageChildDaily)).scalar_one()
    assert (row.kind, row.count, row.input_tokens, row.output_tokens) == ("stuck", 1, 100, 50)


def test_fallback_is_not_counted(client: TestClient, child_user: User, child: Child,
                                 db: Session, monkeypatch):
    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: _BrokenProvider())
    (task, step), = _stuck_task(db, child)
    assert _stuck(client, child_user, task, step).status_code == 200
    assert db.execute(select(AIUsageChildDaily)).scalars().all() == []


def test_breakdown_records_tokens_and_uses_the_india_day(
    client: TestClient, caregiver: User, child: Child, db: Session, monkeypatch
):
    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: RecordingProvider())
    monkeypatch.setattr(ai_service, "india_today", lambda: date(2026, 12, 13))
    monkeypatch.setattr(ai_budget, "india_today", lambda: date(2026, 12, 13))
    task = Task(child_id=child.id, title="Tidy desk")
    db.add(task); db.commit()
    r = client.post(f"/tasks/{task.id}/breakdown", headers=make_auth_header(caregiver.clerk_user_id))
    assert r.status_code == 200
    usage = db.execute(select(AIUsageChildDaily)).scalar_one()
    assert (usage.kind, usage.usage_date, usage.input_tokens) == ("breakdown", date(2026, 12, 13), 100)
    caregiver_row = db.execute(select(AIUsageDaily)).scalar_one()
    assert caregiver_row.usage_date == date(2026, 12, 13)


def test_circuit_opens_after_three_failures_and_closes_later():
    assert circuit.allow(now=0)
    for t in (1, 2, 3):
        circuit.record_failure(now=t)
    assert not circuit.allow(now=4)
    assert circuit.allow(now=3 + circuit.OPEN_SECONDS)


def test_old_failures_do_not_open_the_circuit():
    circuit.record_failure(now=0)
    circuit.record_failure(now=1)
    circuit.record_failure(now=1 + circuit.WINDOW + 1)
    assert circuit.allow(now=200)


def test_open_circuit_skips_gemini_entirely(client: TestClient, child_user: User, child: Child,
                                            db: Session, monkeypatch):
    """Once Gemini has failed 3 times, the next child gets the fallback without any wait."""
    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: _BrokenProvider())
    _BrokenProvider.calls = 0
    pairs = _stuck_task(db, child, 3)
    _stuck(client, child_user, *pairs[0])  # 2 failed attempts
    _stuck(client, child_user, *pairs[1])  # 1 more: the circuit opens
    calls = _BrokenProvider.calls
    assert calls == 3
    r = _stuck(client, child_user, *pairs[2])
    assert r.status_code == 200
    assert _BrokenProvider.calls == calls
    assert r.json()["updated_step"]["description"].startswith(fallbacks.refine_prefix("en"))
