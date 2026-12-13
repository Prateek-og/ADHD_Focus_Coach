"""Phase 4 backlog items that need no AI: per-day tasks, read marks, the
caregiver's language, one feedback per task, avatar per child, unlock levels."""

from datetime import date, datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.child import Child
from app.models.feedback import Feedback
from app.models.notification import Notification, NotificationStatus, NotificationType
from app.models.task import FocusState, Task, TaskStatus
from app.models.task_step import TaskStep, TaskStepStatus
from app.models.user import User
from app.services.task_service import tasks_on_day
from tests.conftest import make_auth_header


def utc(y, m, d, hh=0, mm=0):
    return datetime(y, m, d, hh, mm, tzinfo=timezone.utc)


# ---------------------------------------------------------------- per-day list

def test_tasks_on_day_rules():
    day = date(2026, 12, 13)
    t = lambda **kw: Task(child_id=1, title="x", **kw)  # noqa: E731
    cases = {
        "no time": t(status=TaskStatus.PENDING),
        "today": t(status=TaskStatus.PENDING, scheduled_at=datetime(2026, 12, 13, 4, 0)),
        "carried over": t(status=TaskStatus.IN_PROGRESS, scheduled_at=datetime(2026, 12, 10, 4, 0)),
        "tomorrow": t(status=TaskStatus.PENDING, scheduled_at=datetime(2026, 12, 14, 4, 0)),
        # 19:00 UTC on the 12th is 00:30 IST on the 13th.
        "today in India": t(status=TaskStatus.PENDING, scheduled_at=datetime(2026, 12, 12, 19, 0)),
        "done today": t(status=TaskStatus.COMPLETED, completed_at=utc(2026, 12, 13, 5)),
        "done yesterday": t(status=TaskStatus.COMPLETED, completed_at=utc(2026, 12, 12, 5)),
        "done today, old row": t(status=TaskStatus.COMPLETED, last_activity_at=utc(2026, 12, 13, 6)),
        "cancelled": t(status=TaskStatus.CANCELLED),
    }
    kept = [name for name, task in cases.items() if task in tasks_on_day(list(cases.values()), day)]
    assert kept == ["no time", "today", "carried over", "today in India", "done today",
                    "done today, old row"]


def test_tasks_day_filter_on_the_api(client: TestClient, caregiver: User, child: Child, db: Session):
    db.add_all([
        Task(child_id=child.id, title="Today", scheduled_at=datetime(2026, 12, 13, 4, 0)),
        Task(child_id=child.id, title="Later", scheduled_at=datetime(2026, 12, 20, 4, 0)),
    ])
    db.commit()
    h = make_auth_header(caregiver.clerk_user_id)
    titles = [t["title"] for t in client.get(f"/tasks?child_id={child.id}&day=2026-12-13", headers=h).json()]
    assert titles == ["Today"]
    assert len(client.get(f"/tasks?child_id={child.id}", headers=h).json()) == 2


def test_finishing_a_task_sets_completed_at(client: TestClient, child_user: User, child: Child, db: Session):
    task = Task(child_id=child.id, title="One step", focus_state=FocusState.ACTIVE,
                status=TaskStatus.IN_PROGRESS, current_step_position=1)
    db.add(task); db.commit()
    step = TaskStep(task_id=task.id, position=1, description="Do it", estimated_minutes=2,
                    status=TaskStepStatus.IN_PROGRESS)
    db.add(step); db.commit()
    r = client.post(f"/tasks/{task.id}/steps/{step.id}/complete", json={"expected_step_position": 1},
                    headers=make_auth_header(child_user.clerk_user_id))
    assert r.json()["result"] == "TASK_COMPLETED"
    db.refresh(task)
    assert task.completed_at is not None


# ---------------------------------------------------------------- read marks

def _note(db: Session, user_id: int, child: Child) -> Notification:
    n = Notification(user_id=user_id, child_id=child.id, type=NotificationType.TASK_REMINDER,
                     message="It's time", scheduled_at=datetime(2026, 1, 1),
                     status=NotificationStatus.SENT)
    db.add(n); db.commit()
    return n


def test_read_marks_are_per_reader(client: TestClient, caregiver: User, child_user: User,
                                   child: Child, db: Session):
    note = _note(db, child_user.id, child)  # the child's reminder; the caregiver sees it too
    cg, ch = make_auth_header(caregiver.clerk_user_id), make_auth_header(child_user.clerk_user_id)
    assert client.post(f"/notifications/{note.id}/read", headers=cg).status_code == 204
    assert client.get("/notifications", headers=cg).json()[0]["read"] is True
    assert client.get("/notifications", headers=ch).json()[0]["read"] is False
    db.refresh(note)
    assert note.status == NotificationStatus.SENT  # the notification itself is unchanged
    # Twice is fine.
    assert client.post(f"/notifications/{note.id}/read", headers=cg).status_code == 204


def test_read_all_and_other_users_notifications(client: TestClient, caregiver: User, caregiver2: User,
                                                child: Child, child2: Child, db: Session):
    mine = [_note(db, caregiver.id, child) for _ in range(2)]
    theirs = _note(db, caregiver2.id, child2)
    h = make_auth_header(caregiver.clerk_user_id)
    assert client.post(f"/notifications/{theirs.id}/read", headers=h).status_code == 404
    assert client.post("/notifications/read-all", headers=h).status_code == 204
    assert all(n["read"] for n in client.get("/notifications", headers=h).json())
    assert len(mine) == 2
    other = client.get("/notifications", headers=make_auth_header(caregiver2.clerk_user_id)).json()
    assert [n["read"] for n in other] == [False]


# ---------------------------------------------------------------- caregiver language

def test_caregiver_saves_own_language(client: TestClient, caregiver: User, child_user: User, child: Child):
    h = make_auth_header(caregiver.clerk_user_id)
    assert client.get("/auth/me", headers=h).json()["language"] == "en"
    assert client.patch("/auth/me", json={"language": "hi"}, headers=h).json() == {"language": "hi", "tap_sound": False}
    assert client.get("/auth/me", headers=h).json()["language"] == "hi"
    assert client.patch("/auth/me", json={"language": "fr"}, headers=h).status_code == 422
    ch = make_auth_header(child_user.clerk_user_id)
    assert client.patch("/auth/me", json={"language": "hi"}, headers=ch).status_code == 403



def test_caregiver_tap_sound_is_off_by_default_and_saved(client: TestClient, caregiver: User, child_user: User, child: Child):
    h = make_auth_header(caregiver.clerk_user_id)
    assert client.get("/auth/me", headers=h).json()["tap_sound"] is False  # off by default
    # Only the field given changes: the language stays.
    assert client.patch("/auth/me", json={"tap_sound": True}, headers=h).json() == {"language": "en", "tap_sound": True}
    me = client.get("/auth/me", headers=h).json()
    assert me["tap_sound"] is True and me["language"] == "en"
    assert client.patch("/auth/me", json={"language": "hi"}, headers=h).json() == {"language": "hi", "tap_sound": True}
    assert client.patch("/auth/me", json={"tap_sound": False}, headers=h).json()["tap_sound"] is False
    # Nothing to change, or not a yes/no: refused.
    assert client.patch("/auth/me", json={}, headers=h).status_code == 422
    assert client.patch("/auth/me", json={"tap_sound": "loud"}, headers=h).status_code == 422
    # A child has its own sound setting (children.sound_on), not this one.
    ch = make_auth_header(child_user.clerk_user_id)
    assert "tap_sound" not in client.get("/auth/me", headers=ch).json()
    assert client.patch("/auth/me", json={"tap_sound": True}, headers=ch).status_code == 403
    # It is part of the data export.
    assert client.get("/auth/me/export", headers=h).json()["account"]["tap_sound"] is False

# ---------------------------------------------------------------- one feedback per task

def test_second_feedback_returns_the_first(client: TestClient, child_user: User, child: Child, db: Session):
    task = Task(child_id=child.id, title="Done", status=TaskStatus.COMPLETED)
    db.add(task); db.commit()
    h = make_auth_header(child_user.clerk_user_id)
    first = client.post(f"/tasks/{task.id}/feedback", json={"task_difficulty": "SUPER_EASY"}, headers=h)
    again = client.post(f"/tasks/{task.id}/feedback", json={"task_difficulty": "VERY_DIFFICULT"}, headers=h)
    assert (first.status_code, again.status_code) == (201, 200)
    assert again.json()["id"] == first.json()["id"]
    assert again.json()["task_difficulty"] == "SUPER_EASY"
    assert db.execute(select(func.count(Feedback.id))).scalar_one() == 1


# ---------------------------------------------------------------- avatar and unlocks

def _give_points(db: Session, child: Child, points: int):
    db.add(Task(child_id=child.id, title="Reward", status=TaskStatus.COMPLETED, reward_points=0))
    db.commit()
    # 40 per finished task; add reward points for the rest.
    task = db.execute(select(Task).where(Task.title == "Reward")).scalar_one()
    task.reward_points = max(0, points - 40)
    db.commit()


def test_avatar_defaults_and_rules(client: TestClient, child_user: User, child: Child, db: Session):
    h = make_auth_header(child_user.clerk_user_id)
    url = f"/children/{child.id}/avatar"
    assert client.get(url, headers=h).json() == {"character": "buddy", "accessories": []}

    def put(character, accessories):
        return client.put(url, json={"character": character, "accessories": accessories}, headers=h)

    assert put("buddy", ["cap", "bow"]).status_code == 200                  # free items
    assert put("buddy", ["glasses"]).status_code == 403                      # 200 points needed
    assert put("buddy", ["scarf", "bow"]).status_code == 422                 # two neck items
    assert put("snek", ["cap"]).status_code == 422                           # retired in Phase 5
    assert put("dragon", []).status_code == 422
    assert put("buddy", ["cap", "cap"]).status_code == 422

    _give_points(db, child, 200)
    r = put("buddy", ["bow", "glasses", "cap"])
    assert r.status_code == 200
    assert r.json() == {"character": "buddy", "accessories": ["cap", "glasses", "bow"]}
    assert client.get(url, headers=h).json()["accessories"] == ["cap", "glasses", "bow"]


@pytest.mark.parametrize("points, unlocked", [(0, {"cap", "bow"}), (200, {"cap", "bow", "glasses"}),
                                              (300, {"cap", "bow", "glasses", "scarf"})])
def test_market_unlocks_follow_points(points, unlocked, client: TestClient, child_user: User,
                                      child: Child, db: Session):
    if points:
        _give_points(db, child, points)
    body = client.get("/market", headers=make_auth_header(child_user.clerk_user_id)).json()
    assert body["points"] == points
    assert {a["id"] for a in body["accessories"] if a["unlocked"]} == unlocked
    assert [c["id"] for c in body["characters"]] == ["buddy", "momo", "tara", "golu"]


def test_avatar_and_market_access(client: TestClient, caregiver: User, caregiver2: User,
                                  child: Child, child2: Child):
    h = make_auth_header(caregiver.clerk_user_id)
    assert client.get(f"/children/{child.id}/avatar", headers=h).status_code == 200
    assert client.get(f"/market?child_id={child.id}", headers=h).status_code == 200
    assert client.get(f"/children/{child2.id}/avatar", headers=h).status_code == 404
    assert client.put(f"/children/{child2.id}/avatar", json={"character": "buddy"}, headers=h).status_code == 404
    assert client.get("/market", headers=h).status_code == 400  # caregiver must name the child
