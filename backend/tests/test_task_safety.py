"""
The safety check while Gemini is down: the task stays visible with generic
steps and no AI, the check runs again by itself, and a task that fails it is
hidden from the child and reported to the caregiver.
"""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai import fallbacks
from app.guardrails.guardrails_service import GuardrailsService
from app.models.child import Child
from app.models.notification import Notification, NotificationStatus, NotificationType
from app.models.task import Task
from app.models.user import User
from app.services import ai_service, safety_recheck
from app.services.notification_service import NotificationService
from tests.conftest import make_auth_header


class Gemini:
    """Switchable safety check: "up" refuses texts with "knife", "down" fails."""

    def __init__(self):
        self.up = True
        self.seen = []

    def check_input(self, text):
        self.seen.append(text)
        if not self.up:
            raise HTTPException(status_code=503, detail="Safety validation is unavailable.")
        if "knife" in text:
            raise HTTPException(status_code=400, detail="Request blocked by safety policies.")


@pytest.fixture
def gemini(monkeypatch):
    g = Gemini()
    monkeypatch.setattr(GuardrailsService, "check_input", staticmethod(g.check_input))
    return g


@pytest.fixture
def api(client: TestClient, caregiver: User, child_user: User, child: Child, db: Session):
    class Api:
        cg, kid = make_auth_header(caregiver.clerk_user_id), make_auth_header(child_user.clerk_user_id)

        def create(self, title, breakdown=True, **extra):
            task_id = client.post("/tasks", json={"child_id": child.id, "title": title, **extra}, headers=self.cg).json()["id"]
            self.breakdown = client.post(f"/tasks/{task_id}/breakdown", headers=self.cg) if breakdown else None
            return task_id

        def status(self, task_id):
            return client.get(f"/tasks/{task_id}", headers=self.cg).json()["safety_status"]

        def child_sees(self, task_id):
            listed = task_id in [t["id"] for t in client.get("/tasks", headers=self.kid).json()]
            codes = {client.get(f"/tasks/{task_id}{p}", headers=self.kid).status_code for p in ("", "/steps", "/focus-state")}
            assert codes == ({200} if listed else {404})
            return listed

        def notes(self, who):
            return [n["message_key"] for n in client.get("/notifications", headers=who).json()]

        def edit(self, task_id, **body):
            return client.patch(f"/tasks/{task_id}", json=body, headers=self.cg).json()["safety_status"]

        def recheck(self):
            """One round, as if the tasks were made a while ago."""
            for task in db.execute(select(Task)).scalars():
                task.created_at = datetime.now(timezone.utc) - timedelta(minutes=10)
            db.commit()
            return safety_recheck.recheck_open_tasks(db)

    return Api()


BLOCKED = "notify.msg.TASK_BLOCKED"


def test_outage_shows_the_task_with_generic_steps_then_passes(gemini, api):
    gemini.up = False
    task_id = api.create("Tidy the desk")
    assert [s["description"] for s in api.breakdown.json()] == [t for t, _ in fallbacks.breakdown_steps("en")]
    assert api.status(task_id) == "pending" and api.child_sees(task_id)

    assert api.recheck() == 0  # still down
    assert api.status(task_id) == "pending" and api.child_sees(task_id)

    gemini.up = True
    assert api.recheck() == 1
    assert api.status(task_id) == "passed" and api.child_sees(task_id)
    assert api.notes(api.cg) == []


def test_unsafe_task_is_hidden_and_reported_once_gemini_is_back(gemini, api, db, caregiver):
    gemini.up = False
    past = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    task_id = api.create("Play with a knife", scheduled_at=past)
    assert api.child_sees(task_id)
    assert api.notes(api.kid) == ["notify.msg.TASK_REMINDER"]

    gemini.up = True
    api.recheck()
    api.recheck()
    assert api.status(task_id) == "blocked" and not api.child_sees(task_id)
    assert api.notes(api.kid) == []  # the reminder would show the title
    assert api.notes(api.cg).count(BLOCKED) == 1
    note = db.execute(select(Notification).where(Notification.message_key == BLOCKED)).scalar_one()
    assert note.user_id == caregiver.id and "knife" in note.message


def test_no_reminder_is_pushed_for_a_hidden_task(gemini, api, db, monkeypatch):
    pushed = []
    monkeypatch.setattr(NotificationService, "send_to_user_devices", staticmethod(lambda *a: pushed.append(a) or 1))
    for title in ("Play with a knife", "Tidy the desk"):
        api.create(title, scheduled_at="2026-01-01T10:00:00Z")
    NotificationService.dispatch_due_notifications(db)
    assert [args[3] for args in pushed] == ['It\'s time for "Tidy the desk".']


def test_refused_right_away_is_hidden_too(gemini, api):
    task_id = api.create("Play with a knife")
    assert api.breakdown.status_code == 400
    assert api.status(task_id) == "blocked" and not api.child_sees(task_id)


def test_edited_text_is_checked_again(gemini, api):
    task_id = api.create("Tidy the desk")
    assert api.status(task_id) == "passed"
    assert api.edit(task_id, title="Tidy the desk", priority=3) == "passed"  # same text
    assert api.edit(task_id, description="with a knife") == "pending"
    api.recheck()
    assert api.status(task_id) == "blocked"

    # Fixing the text must not show it to the child before it has passed.
    gemini.up = False
    assert api.edit(task_id, description="with a cloth") == "held"
    api.recheck()
    assert api.status(task_id) == "held" and not api.child_sees(task_id)
    gemini.up = True
    api.recheck()
    assert api.status(task_id) == "passed" and api.child_sees(task_id)


def test_task_without_ai_steps_is_checked_too(gemini, api):
    task_id = api.create("Play with a knife", breakdown=False)
    assert api.status(task_id) == "pending"
    api.recheck()
    assert api.status(task_id) == "blocked"


def test_new_tasks_are_left_to_the_caregivers_own_request(gemini, api, db):
    api.create("Tidy the desk", breakdown=False)
    gemini.seen.clear()
    assert safety_recheck.recheck_open_tasks(db) == 0
    assert gemini.seen == []


def test_result_for_old_text_is_thrown_away(gemini, api, db):
    task_id = api.create("Tidy the desk", breakdown=False)
    assert not safety_recheck._store_result(db, task_id, "Older title", None, blocked=True)
    assert api.status(task_id) == "pending"


def test_rounds_stop_early_while_gemini_is_down(gemini, api):
    for n in range(4):
        api.create(f"Task {n}", breakdown=False)
    gemini.up = False
    gemini.seen.clear()
    api.recheck()
    assert len(gemini.seen) == safety_recheck.GIVE_UP_AFTER


@pytest.mark.parametrize("reason", ["CONFUSED", "TOO_LONG"])
def test_stuck_uses_no_ai_while_the_check_is_open(reason, gemini, api, client, monkeypatch):
    gemini.up = False
    task_id = api.create("Tidy the desk")
    gemini.up = True  # back, but this task isn't checked yet
    gemini.seen.clear()
    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: pytest.fail("AI was used"))
    client.post(f"/tasks/{task_id}/start", headers=api.kid)
    step = client.get(f"/tasks/{task_id}/focus-state", headers=api.kid).json()["current_step"]
    r = client.post(f"/tasks/{task_id}/steps/{step['id']}/stuck",
                    json={"reason": reason, "expected_step_position": 1}, headers=api.kid)
    assert r.status_code == 200 and gemini.seen == []


def test_moving_the_time_keeps_the_blocked_message(gemini, api, db):
    task_id = api.create("Play with a knife", breakdown=False)
    api.recheck()
    api.edit(task_id, scheduled_at="2026-01-01T10:00:00Z")
    note = db.execute(select(Notification).where(Notification.message_key == BLOCKED)).scalar_one()
    assert note.status == NotificationStatus.SENT and note.type == NotificationType.CAREGIVER_UPDATE
