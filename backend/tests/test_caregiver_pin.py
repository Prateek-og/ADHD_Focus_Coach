"""Caregiver PIN (exactly 4 digits): set/remove, unlock from a child session, lockout, old PINs."""

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core import pin as pin_policy
from app.models.child import Child
from app.models.user import User
from tests.conftest import make_auth_header


def _set_pin(client, caregiver, pin="2468"):
    return client.put("/auth/caregiver-pin", json={"pin": pin}, headers=make_auth_header(caregiver.clerk_user_id))


def test_pin_is_hashed_not_stored_plain(client: TestClient, caregiver: User, db: Session):
    assert _set_pin(client, caregiver).json() == {"is_set": True, "needs_new": False}
    db.refresh(caregiver)
    assert caregiver.caregiver_pin_hash.startswith("scrypt4$")
    assert "2468" not in caregiver.caregiver_pin_hash
    assert pin_policy.verify_pin("2468", caregiver.caregiver_pin_hash)
    assert not pin_policy.verify_pin("2469", caregiver.caregiver_pin_hash)


def test_pin_must_be_exactly_4_digits(client: TestClient, caregiver: User):
    for bad in ("123", "12345", "123456", "1234567", "12a4", "١٢٣٤", "१२३४", ""):
        r = _set_pin(client, caregiver, bad)
        assert r.status_code == 422, bad
        assert "4 digits" in r.json()["detail"]
    assert _set_pin(client, caregiver, "0000").status_code == 200


def _old_hash(pin: str) -> str:
    """A hash as stored before the 4-digit rule ("scrypt$", any length 4 to 6)."""
    return "scrypt" + pin_policy.hash_pin(pin)[len("scrypt4"):]


def test_an_old_pin_needs_a_new_one_before_the_next_switch(
    client: TestClient, caregiver: User, child: Child, child_user: User, db: Session
):
    caregiver.caregiver_pin_hash = _old_hash("123456")
    db.commit()
    h = make_auth_header(caregiver.clerk_user_id)
    assert client.get("/auth/caregiver-pin", headers=h).json() == {"is_set": True, "needs_new": True}
    assert client.post(f"/children/{child.id}/sign-in-ticket", headers=h).status_code == 409
    # Too long for the rule: it can't be typed on the lock screen any more.
    r = client.post("/auth/caregiver-unlock", json={"pin": "123456"}, headers=make_auth_header(child_user.clerk_user_id))
    assert r.status_code == 403
    _set_pin(client, caregiver, "1357")
    assert client.get("/auth/caregiver-pin", headers=h).json() == {"is_set": True, "needs_new": False}
    assert client.post(f"/children/{child.id}/sign-in-ticket", headers=h).status_code == 200


def test_an_old_4_digit_pin_still_unlocks_and_is_kept_in_the_new_form(
    client: TestClient, caregiver: User, child: Child, child_user: User, db: Session
):
    caregiver.caregiver_pin_hash = _old_hash("2468")
    db.commit()
    r = client.post("/auth/caregiver-unlock", json={"pin": "2468"}, headers=make_auth_header(child_user.clerk_user_id))
    assert r.status_code == 200
    db.refresh(caregiver)
    assert caregiver.caregiver_pin_hash.startswith("scrypt4$")
    assert pin_policy.verify_pin("2468", caregiver.caregiver_pin_hash)
    h = make_auth_header(caregiver.clerk_user_id)
    assert client.get("/auth/caregiver-pin", headers=h).json() == {"is_set": True, "needs_new": False}


def test_pin_status_and_remove(client: TestClient, caregiver: User):
    h = make_auth_header(caregiver.clerk_user_id)
    assert client.get("/auth/caregiver-pin", headers=h).json() == {"is_set": False, "needs_new": False}
    _set_pin(client, caregiver)
    assert client.get("/auth/caregiver-pin", headers=h).json() == {"is_set": True, "needs_new": False}
    assert client.delete("/auth/caregiver-pin", headers=h).json() == {"is_set": False, "needs_new": False}


def test_child_cannot_set_pin(client: TestClient, child_user: User, child: Child):
    assert _set_pin(client, child_user).status_code == 403


def test_unlock_with_right_pin_returns_caregiver_ticket(
    client: TestClient, caregiver: User, child_user: User, child: Child
):
    _set_pin(client, caregiver)
    r = client.post("/auth/caregiver-unlock", json={"pin": "2468"}, headers=make_auth_header(child_user.clerk_user_id))
    assert r.status_code == 200
    assert r.json() == {"ticket": f"ticket_for_{caregiver.clerk_user_id}"}


def test_unlock_only_from_child_session(client: TestClient, caregiver: User, child: Child):
    _set_pin(client, caregiver)
    r = client.post("/auth/caregiver-unlock", json={"pin": "2468"}, headers=make_auth_header(caregiver.clerk_user_id))
    assert r.status_code == 403


def test_unlock_uses_own_caregivers_pin_only(
    client: TestClient, caregiver: User, caregiver2: User, child_user2: User, child: Child, child2: Child
):
    _set_pin(client, caregiver, "2468")          # caregiver of child 1
    r = client.post("/auth/caregiver-unlock", json={"pin": "2468"}, headers=make_auth_header(child_user2.clerk_user_id))
    assert r.status_code == 409                  # caregiver2 has no PIN; caregiver1's PIN is irrelevant


def test_unlock_without_pin_set_says_use_password(client: TestClient, child_user: User, child: Child):
    r = client.post("/auth/caregiver-unlock", json={"pin": "2468"}, headers=make_auth_header(child_user.clerk_user_id))
    assert r.status_code == 409
    assert "password" in r.json()["detail"]


def test_wrong_pins_lock_out_after_max_attempts(
    client: TestClient, caregiver: User, child_user: User, child: Child, db: Session
):
    _set_pin(client, caregiver)
    h = make_auth_header(child_user.clerk_user_id)
    for _ in range(pin_policy.MAX_ATTEMPTS):
        assert client.post("/auth/caregiver-unlock", json={"pin": "0000"}, headers=h).status_code == 403
    locked = client.post("/auth/caregiver-unlock", json={"pin": "2468"}, headers=h)
    assert locked.status_code == 429          # even the right PIN is refused while locked
    assert int(locked.headers["Retry-After"]) > 0

    db.refresh(caregiver)
    caregiver.pin_locked_until = datetime.now(timezone.utc) - timedelta(seconds=1)
    db.commit()
    assert client.post("/auth/caregiver-unlock", json={"pin": "2468"}, headers=h).status_code == 200


def test_successful_unlock_resets_failed_attempts(
    client: TestClient, caregiver: User, child_user: User, child: Child, db: Session
):
    _set_pin(client, caregiver)
    h = make_auth_header(child_user.clerk_user_id)
    for _ in range(pin_policy.MAX_ATTEMPTS - 1):
        client.post("/auth/caregiver-unlock", json={"pin": "0000"}, headers=h)
    assert client.post("/auth/caregiver-unlock", json={"pin": "2468"}, headers=h).status_code == 200
    db.refresh(caregiver)
    assert caregiver.pin_failed_attempts == 0
