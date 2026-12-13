"""Per-child language setting ("en" | "hi"), saved on the backend and used by the AI."""

import uuid

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.ai import fallbacks
from app.models.child import Child
from app.models.task import Task
from app.models.user import User
from app.services import ai_service
from tests.conftest import make_auth_header


def _new_child(client, caregiver, **extra):
    payload = {
        "name": "Meera", "age": 8, "class_name": "Class 3",
        "username": f"child_{uuid.uuid4().hex[:8]}", "password": "StrongPassword!12345",
        **extra,
    }
    return client.post("/children", json=payload, headers=make_auth_header(caregiver.clerk_user_id))


def test_language_defaults_to_english(client: TestClient, caregiver: User):
    r = _new_child(client, caregiver)
    assert r.status_code == 201
    assert r.json()["language"] == "en"


def test_language_can_be_set_and_changed(client: TestClient, caregiver: User):
    r = _new_child(client, caregiver, language="hi")
    assert r.status_code == 201 and r.json()["language"] == "hi"
    child_id = r.json()["id"]
    h = make_auth_header(caregiver.clerk_user_id)
    r = client.patch(f"/children/{child_id}", json={"language": "en"}, headers=h)
    assert r.status_code == 200 and r.json()["language"] == "en"
    assert client.get(f"/children/{child_id}", headers=h).json()["language"] == "en"


def test_only_english_and_hindi_are_accepted(client: TestClient, caregiver: User, child: Child):
    assert _new_child(client, caregiver, language="hinglish").status_code == 422
    r = client.patch(f"/children/{child.id}", json={"language": "fr"},
                     headers=make_auth_header(caregiver.clerk_user_id))
    assert r.status_code == 422


def test_me_gives_a_child_account_its_language(client: TestClient, child_user: User,
                                              child: Child, db: Session):
    child.language = "hi"; db.commit()
    me = client.get("/auth/me", headers=make_auth_header(child_user.clerk_user_id)).json()
    assert me["child"] == {"id": child.id, "name": child.name, "language": "hi", "sound_on": True}


def test_me_for_caregiver_has_no_child_block(client: TestClient, caregiver: User):
    me = client.get("/auth/me", headers=make_auth_header(caregiver.clerk_user_id)).json()
    assert "child" not in me


class _BrokenProvider:
    def generate_json(self, system_prompt, user_prompt):
        raise ConnectionError("down")


def test_ai_uses_the_childs_language(client: TestClient, caregiver: User, child: Child,
                                     db: Session, monkeypatch):
    child.language = "hi"; db.commit()
    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: _BrokenProvider())
    t = Task(child_id=child.id, title="Tidy desk")
    db.add(t); db.commit()
    r = client.post(f"/tasks/{t.id}/breakdown", headers=make_auth_header(caregiver.clerk_user_id))
    assert [s["description"] for s in r.json()] == [x for x, _ in fallbacks.breakdown_steps("hi")]


def test_export_gives_preferences_as_codes(client: TestClient, caregiver: User, child: Child, db: Session):
    from app.models.child_ai_context import ChildAIContext
    from app.services.feedback_service import HELPED_BY_PREFERENCES
    text = "; ".join([HELPED_BY_PREFERENCES["TIMER"], HELPED_BY_PREFERENCES["SMALL_STEPS"]])
    db.add(ChildAIContext(child_id=child.id, preferences=text)); db.commit()
    r = client.get(f"/children/{child.id}/export", headers=make_auth_header(caregiver.clerk_user_id))
    assert r.json()["preference_codes"] == ["TIMER", "SMALL_STEPS"]
