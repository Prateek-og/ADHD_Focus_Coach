"""The UI may only credit AI for steps that really came from the AI.

tasks.steps_source records it: "ai", "fallback" (generic template after the
AI failed) or "manual" (client-supplied). The fallback must never be cached.
"""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

import app.core.redis as redis_mod
from app.models.child import Child
from app.models.task import Task
from app.models.user import User
from app.services import ai_service
from tests.conftest import make_auth_header


def _task(db: Session, child: Child, title="Pack school bag") -> Task:
    t = Task(child_id=child.id, title=title, description="books, pencil case, water bottle")
    db.add(t); db.commit(); db.refresh(t)
    return t


def test_ai_breakdown_marks_steps_as_ai(client: TestClient, caregiver: User, child: Child, db: Session):
    t = _task(db, child)
    h = make_auth_header(caregiver.clerk_user_id)
    assert client.post(f"/tasks/{t.id}/breakdown", headers=h).status_code == 200
    assert client.get(f"/tasks/{t.id}", headers=h).json()["steps_source"] == "ai"


class _BrokenProvider:
    def generate_json(self, system_prompt, user_prompt):
        raise ConnectionError("model not found")


def test_failed_ai_marks_fallback_and_is_not_cached(
    client: TestClient, caregiver: User, child: Child, db: Session, monkeypatch
):
    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: _BrokenProvider())
    t = _task(db, child)
    h = make_auth_header(caregiver.clerk_user_id)
    r = client.post(f"/tasks/{t.id}/breakdown", headers=h)
    assert r.status_code == 200
    assert client.get(f"/tasks/{t.id}", headers=h).json()["steps_source"] == "fallback"
    cached = [k for k in redis_mod.get_redis().data if k.startswith("ai_response:")]
    assert cached == [], "generic fallback steps must not be cached as AI output"


def test_client_supplied_steps_are_manual(client: TestClient, caregiver: User, child: Child):
    h = make_auth_header(caregiver.clerk_user_id)
    r = client.post("/tasks", json={
        "child_id": child.id, "title": "Water the plants",
        "steps": [{"description": "Fill the can", "estimated_minutes": 2}],
    }, headers=h)
    assert r.status_code == 201
    assert r.json()["steps_source"] == "manual"


def test_task_without_steps_has_no_source(client: TestClient, caregiver: User, child: Child):
    h = make_auth_header(caregiver.clerk_user_id)
    r = client.post("/tasks", json={"child_id": child.id, "title": "Read a story"}, headers=h)
    assert r.status_code == 201
    assert r.json()["steps_source"] is None
