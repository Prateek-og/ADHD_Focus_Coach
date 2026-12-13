"""Phase 5b: the child's sound setting, saved per child on the server (on by default)."""
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.child import Child
from app.models.user import User, UserRole
from tests.conftest import make_auth_header


def test_sound_is_on_by_default(client: TestClient, child_user: User, child: Child):
    h = make_auth_header(child_user.clerk_user_id)
    assert client.get(f"/children/{child.id}/sound", headers=h).json() == {"on": True}
    assert client.get("/auth/me", headers=h).json()["child"]["sound_on"] is True


def test_the_child_mutes_and_it_is_saved(client: TestClient, child_user: User, child: Child, db: Session):
    h = make_auth_header(child_user.clerk_user_id)
    r = client.put(f"/children/{child.id}/sound", json={"on": False}, headers=h)
    assert r.status_code == 200 and r.json() == {"on": False}
    db.refresh(child)
    assert child.sound_on is False
    assert client.get(f"/children/{child.id}/sound", headers=h).json() == {"on": False}
    assert client.get("/auth/me", headers=h).json()["child"]["sound_on"] is False
    assert client.put(f"/children/{child.id}/sound", json={"on": True}, headers=h).json() == {"on": True}


def test_the_caregiver_sees_and_can_change_it(client: TestClient, caregiver: User, child: Child):
    h = make_auth_header(caregiver.clerk_user_id)
    assert client.put(f"/children/{child.id}/sound", json={"on": False}, headers=h).json() == {"on": False}
    kids = client.get("/children", headers=h).json()
    assert [k["sound_on"] for k in kids if k["id"] == child.id] == [False]


def test_nobody_else_can_read_or_change_it(client: TestClient, child: Child, db: Session):
    stranger = User(clerk_user_id="user_stranger", role=UserRole.CAREGIVER)
    db.add(stranger)
    db.commit()
    h = make_auth_header(stranger.clerk_user_id)
    assert client.get(f"/children/{child.id}/sound", headers=h).status_code in (403, 404)
    assert client.put(f"/children/{child.id}/sound", json={"on": False}, headers=h).status_code in (403, 404)
    db.refresh(child)
    assert child.sound_on is True


def test_only_a_true_or_false_is_accepted(client: TestClient, child_user: User, child: Child):
    h = make_auth_header(child_user.clerk_user_id)
    assert client.put(f"/children/{child.id}/sound", json={"on": "loud"}, headers=h).status_code == 422
    assert client.put(f"/children/{child.id}/sound", json={}, headers=h).status_code == 422
