"""Phase 6: the privacy notice consent, exporting the data, and deleting the account for good."""
from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.privacy import NOTICE_VERSION
from app.models.user import User, UserRole
from app.services import account_service
from tests.conftest import make_auth_header


def _tables():
    return account_service._tables()


def _fill(db: Session, tag: str) -> dict:
    """A caregiver with two children (one soft-deleted), their logins and a row in every table."""
    t = _tables()
    ins = lambda table_name, **v: db.execute(t[table_name].insert().values(**v)).inserted_primary_key[0]  # noqa: E731
    cg = ins("users", clerk_user_id=f"clerk_cg_{tag}", role="CAREGIVER", consent_version=NOTICE_VERSION, caregiver_pin_hash="scrypt4$secret")
    ids = {"caregiver": cg, "users": [cg], "kids": [], "tasks": []}
    for i, deleted in enumerate([False, True]):
        login = ins("users", clerk_user_id=f"clerk_child_{tag}_{i}", role="CHILD")
        kid = ins("children", caregiver_id=cg, user_id=login, name=f"Kid {tag}{i}", age=8, class_name="3", is_deleted=deleted)
        task = ins("tasks", child_id=kid, title=f"Task {tag}{i}")
        step = ins("task_steps", task_id=task, position=1, description="Step", estimated_minutes=2)
        fb = ins("feedback", child_id=kid, task_id=task)
        note = ins("notifications", user_id=cg, child_id=kid, task_id=task, type="TASK_REMINDER", message="m", scheduled_at=datetime(2026, 1, 1))
        ins("notification_reads", notification_id=note, user_id=cg)
        ins("notification_reads", notification_id=note, user_id=login)
        ins("telemetry_events", event_id=f"e{tag}{i}", user_id=login, child_id=kid, task_id=task, task_step_id=step, event_type="TASK_STARTED")
        ins("buddy_line_packs", task_id=task, language="en", prompt_version="v", lines={})
        ins("child_text_alerts", child_id=kid, feedback_id=fb, level="urgent", category="harm", source="note", text="t")
        ins("buddy_memories", child_id=kid, feedback_id=fb, kind="like", text_en="x", text_hi="x", source="note")
        ins("progress_snapshots", child_id=kid)
        ins("ai_usage_child_daily", child_id=kid, usage_date=date(2026, 1, 1), kind="lines")
        ins("child_ai_context", child_id=kid)
        ins("caregiver_insights", child_id=kid, week_start=date(2026, 1, 5), language="en", data_hash="h", notes=[], source="ai")
        ins("devices", user_id=login, expo_push_token=f"tok{tag}{i}", platform="web")
        ids["users"].append(login)
        ids["kids"].append(kid)
        ids["tasks"].append(task)
    ins("devices", user_id=cg, expo_push_token=f"tok{tag}", platform="web")
    ins("ai_usage_daily", caregiver_id=cg, usage_date=date(2026, 1, 1))
    ins("push_subscriptions", user_id=cg, endpoint=f"https://fcm.googleapis.com/fcm/send/{tag}",
        p256dh="p" * 87, auth="a" * 22, failures=0, created_at=datetime(2026, 1, 1))
    db.commit()
    return ids


def _owned_rows(db: Session, ids: dict) -> dict:
    """How many rows in each table still belong to this account."""
    t = _tables()
    out = {}
    for name, table in t.items():
        conds = []
        for col, key in (("user_id", "users"), ("caregiver_id", "users"), ("child_id", "kids"), ("task_id", "tasks"), ("id", None)):
            if col in table.c and key:
                conds.append(table.c[col].in_(ids[key]))
        if name == "users":
            conds.append(table.c.id.in_(ids["users"]))
        if name == "children":
            conds.append(table.c.id.in_(ids["kids"]))
        if conds:
            from sqlalchemy import or_
            out[name] = db.execute(select(func.count()).select_from(table).where(or_(*conds))).scalar()
    return {k: v for k, v in out.items() if v}


# ── The consent ──
def test_a_new_caregiver_must_agree_before_adding_a_child(client: TestClient, db: Session):
    fresh = User(clerk_user_id="clerk_new", role=UserRole.CAREGIVER)
    db.add(fresh)
    db.commit()
    h = make_auth_header("clerk_new")
    me = client.get("/auth/me", headers=h).json()
    assert me["consent"] == {"version": None, "at": None, "current": NOTICE_VERSION, "needed": True}
    body = {"name": "Asha", "age": 8, "class_name": "3", "username": "asha_kid", "password": "a" * 16}
    r = client.post("/children", json=body, headers=h)
    assert r.status_code == 403 and r.json()["detail"] == "consent_required"
    assert client.post("/auth/consent", json={"version": "old"}, headers=h).status_code == 409
    r = client.post("/auth/consent", json={"version": NOTICE_VERSION}, headers=h)
    assert r.status_code == 200 and r.json()["needed"] is False
    me = client.get("/auth/me", headers=h).json()
    assert me["consent"]["needed"] is False and me["consent"]["version"] == NOTICE_VERSION and me["consent"]["at"]
    db.refresh(fresh)
    assert fresh.consent_at is not None


def test_an_old_notice_version_asks_again(client: TestClient, db: Session):
    old = User(clerk_user_id="clerk_old", role=UserRole.CAREGIVER, consent_version="2020-01-01", consent_at=datetime(2020, 1, 1))
    db.add(old)
    db.commit()
    assert client.get("/auth/me", headers=make_auth_header("clerk_old")).json()["consent"]["needed"] is True


def test_a_child_gives_no_consent(client: TestClient, child_user: User):
    h = make_auth_header(child_user.clerk_user_id)
    assert "consent" not in client.get("/auth/me", headers=h).json()
    assert client.post("/auth/consent", json={"version": NOTICE_VERSION}, headers=h).status_code == 403


# ── Export ──
def test_export_has_the_families_data_and_no_secrets(client: TestClient, db: Session):
    mine, other = _fill(db, "a"), _fill(db, "b")
    r = client.get("/auth/me/export", headers=make_auth_header("clerk_cg_a"))
    assert r.status_code == 200
    assert "attachment" in r.headers["content-disposition"]
    data = r.json()
    assert data["account"]["id"] == mine["caregiver"]
    assert {c["id"] for c in data["children"]} == set(mine["kids"])
    assert {t["id"] for t in data["tasks"]} == set(mine["tasks"])
    assert len(data["feedback"]) == 2 and len(data["child_text_alerts"]) == 2 and len(data["buddy_memories"]) == 2
    text = r.text
    assert "scrypt4$secret" not in text and "clerk_" not in text
    assert "Kid b" not in text and str(other["caregiver"]) != str(data["account"]["id"])


# ── Deleting the account ──
def test_every_table_that_refers_to_a_family_is_covered():
    t = _tables()
    family = {"users", "children", "tasks", "task_steps", "feedback", "notifications"}
    linked = {name for name, table in t.items() if any(fk.column.table.name in family for c in table.columns for fk in c.foreign_keys)}
    assert linked | {"users"} <= account_service.covered_tables(), linked - account_service.covered_tables()


def test_deleting_the_account_removes_everything_and_only_this_family(client: TestClient, db: Session, monkeypatch):
    gone = []
    monkeypatch.setattr(account_service, "delete_clerk_users", lambda ids: gone.extend(ids) or 0)
    mine, other = _fill(db, "a"), _fill(db, "b")
    before_other = _owned_rows(db, other)
    assert _owned_rows(db, mine)
    h = make_auth_header("clerk_cg_a")
    assert client.request("DELETE", "/auth/me", json={"confirm": False}, headers=h).status_code == 422
    assert _owned_rows(db, mine)
    r = client.request("DELETE", "/auth/me", json={"confirm": True}, headers=h)
    assert r.status_code == 200 and r.json()["deleted"] is True
    db.expire_all()
    assert _owned_rows(db, mine) == {}
    assert _owned_rows(db, other) == before_other
    assert sorted(gone) == ["clerk_cg_a", "clerk_child_a_0", "clerk_child_a_1"]
    # Signed out for good: the old token has no account any more.
    assert client.get("/auth/me", headers=h).status_code in (401, 403, 404)


def test_a_child_cannot_delete_the_family(client: TestClient, child_user: User):
    r = client.request("DELETE", "/auth/me", json={"confirm": True}, headers=make_auth_header(child_user.clerk_user_id))
    assert r.status_code == 403


@pytest.mark.parametrize("message, counted", [("User not found", 0), ("404 gone", 0), ("boom", 1)])
def test_clerk_accounts_already_gone_are_fine(monkeypatch, message, counted):
    class FakeUsers:
        def delete(self, user_id):
            raise RuntimeError(message)

    class FakeClerk:
        users = FakeUsers()
        def __init__(self, **_): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False

    import clerk_backend_api
    monkeypatch.setattr(clerk_backend_api, "Clerk", FakeClerk)
    monkeypatch.setattr(account_service.settings, "CLERK_SECRET_KEY", "sk_test_x")
    assert account_service.delete_clerk_users(["a"]) == counted
