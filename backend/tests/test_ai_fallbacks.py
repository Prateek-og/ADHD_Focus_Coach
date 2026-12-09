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
