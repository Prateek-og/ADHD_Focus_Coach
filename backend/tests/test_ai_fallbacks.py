"""When the AI provider or the safety check fails, the child gets fixed
fallback lines instead of an error; blocked input is still refused."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

import app.guardrails.guardrails_service as gs
from app.ai import fallbacks
from app.models.child import Child
from app.models.task import FocusState, Task
from app.models.task_step import TaskStep, TaskStepStatus
from app.models.user import User
from app.services import ai_service
from tests.conftest import FakeGuardrails, make_auth_header


class _BrokenProvider:
    def generate_json(self, system_prompt, user_prompt):
        raise ConnectionError("gemini down")


def _broken_rails():
    raise ConnectionError("safety model down")


class _BlockOutputOnly:
    def check(self, messages, rail_types):
        return FakeGuardrails(blocked=messages[0]["role"] == "assistant").check(messages, rail_types)


def _active_task(db: Session, child: Child) -> tuple[Task, TaskStep]:
    task = Task(child_id=child.id, title="Pack bag", focus_state=FocusState.ACTIVE,
                current_step_position=1)
    db.add(task); db.commit()
    step = TaskStep(task_id=task.id, position=1, description="Pack your school bag",
                    estimated_minutes=4, status=TaskStepStatus.IN_PROGRESS)
    db.add(step); db.commit()
    return task, step


def _stuck(client, child_user, task, step, reason):
    return client.post(
        f"/tasks/{task.id}/steps/{step.id}/stuck",
        json={"reason": reason, "expected_step_position": 1},
        headers=make_auth_header(child_user.clerk_user_id),
    )


@pytest.fixture(params=["provider_down", "safety_down", "output_blocked"])
def failure(request, monkeypatch):
    if request.param == "provider_down":
        monkeypatch.setattr(ai_service, "get_ai_provider", lambda: _BrokenProvider())
    elif request.param == "safety_down":
        monkeypatch.setattr(gs, "get_guardrails", _broken_rails)
    else:
        monkeypatch.setattr(gs, "get_guardrails", lambda: _BlockOutputOnly())
    return request.param


def test_breakdown_uses_fixed_fallback(failure, client: TestClient, caregiver: User,
                                       child: Child, db: Session):
    t = Task(child_id=child.id, title="Tidy desk")
    db.add(t); db.commit()
    h = make_auth_header(caregiver.clerk_user_id)
    r = client.post(f"/tasks/{t.id}/breakdown", headers=h)
    assert r.status_code == 200
    texts = [s["description"] for s in r.json()]
    assert texts == [text for text, _ in fallbacks.breakdown_steps("en")]


def test_stuck_refine_uses_fixed_fallback(failure, client: TestClient, child_user: User,
                                          child: Child, db: Session):
    task, step = _active_task(db, child)
    r = _stuck(client, child_user, task, step, "TOO_HARD")
    assert r.status_code == 200
    updated = r.json()["updated_step"]
    assert updated["description"] == fallbacks.refine_prefix("en") + "Pack your school bag"
    assert updated["estimated_minutes"] == fallbacks.REFINE_MINUTES


def test_stuck_decompose_uses_fixed_fallback(failure, client: TestClient, child_user: User,
                                             child: Child, db: Session):
    task, step = _active_task(db, child)
    r = _stuck(client, child_user, task, step, "TOO_LONG")
    assert r.status_code == 200
    texts = [s["description"] for s in r.json()["new_steps"]]
    assert texts == [fallbacks.decompose_first_step("en")[0], "Pack your school bag"]


def test_blocked_input_is_still_refused(client: TestClient, caregiver: User, child: Child,
                                        db: Session, monkeypatch):
    monkeypatch.setattr(gs, "get_guardrails", lambda: FakeGuardrails(blocked=True))
    t = Task(child_id=child.id, title="something unsafe")
    db.add(t); db.commit()
    r = client.post(f"/tasks/{t.id}/breakdown", headers=make_auth_header(caregiver.clerk_user_id))
    assert r.status_code == 400


def test_slow_failure_is_not_retried(monkeypatch):
    """After a timeout the child gets the fallback, not a second long wait."""
    calls = []

    class _SlowProvider:
        def generate_json(self, system_prompt, user_prompt):
            calls.append(1)
            clock[0] += ai_service.settings.AI_TIMEOUT_SECONDS
            raise TimeoutError("gemini overloaded")

    clock = [0.0]
    monkeypatch.setattr(ai_service.time, "monotonic", lambda: clock[0])
    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: _SlowProvider())
    result = ai_service.AIService._generate("refine", "s", "u", lambda r: r, lambda r: [], "en")
    assert result is None
    assert len(calls) == 1


def test_daily_limit_is_checked_before_and_reserved_after_the_ai_call(
    client: TestClient, caregiver: User, child: Child, db: Session, monkeypatch
):
    """The usage row is locked only after the AI answered; over the limit, no AI call is made."""
    order = []
    service = ai_service.AIService
    real_generate, real_reserve = service._generate, service._reserve_daily_breakdown
    monkeypatch.setattr(service, "_generate", staticmethod(
        lambda *a, **k: (order.append("ai"), real_generate(*a, **k))[1]))
    monkeypatch.setattr(service, "_reserve_daily_breakdown", staticmethod(
        lambda *a, **k: (order.append("reserve"), real_reserve(*a, **k))[1]))
    monkeypatch.setattr(ai_service.settings, "AI_BREAKDOWN_DAILY_LIMIT", 1)
    headers = make_auth_header(caregiver.clerk_user_id)
    tasks = [Task(child_id=child.id, title=title) for title in ("One", "Two")]
    db.add_all(tasks); db.commit()

    assert client.post(f"/tasks/{tasks[0].id}/breakdown", headers=headers).status_code < 300
    assert order == ["ai", "reserve"]
    assert client.post(f"/tasks/{tasks[1].id}/breakdown", headers=headers).status_code == 429
    assert order == ["ai", "reserve"]


def test_fallback_steps_do_not_use_up_the_daily_limit(
    client: TestClient, caregiver: User, child: Child, db: Session, monkeypatch
):
    """With a limit of 1: a failed AI call leaves it unused, real AI steps then use it."""
    monkeypatch.setattr(ai_service.settings, "AI_BREAKDOWN_DAILY_LIMIT", 1)
    headers = make_auth_header(caregiver.clerk_user_id)
    tasks = [Task(child_id=child.id, title=title) for title in ("One", "Two", "Three")]
    db.add_all(tasks); db.commit()

    def breakdown(task):
        return client.post(f"/tasks/{task.id}/breakdown", headers=headers).status_code

    with monkeypatch.context() as broken:
        broken.setattr(ai_service, "get_ai_provider", lambda: _BrokenProvider())
        assert breakdown(tasks[0]) == 200
    assert breakdown(tasks[1]) == 200
    assert breakdown(tasks[2]) == 429
    db.expire_all()
    assert [t.steps_source for t in tasks] == ["fallback", "ai", None]
