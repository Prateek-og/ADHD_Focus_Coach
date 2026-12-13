"""Phase 6: web push for URGENT child-text alerts (app/services/push_service.py, app/api/push_routes.py)."""

import base64
import json
import os
import re

import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from sqlalchemy import select

from app.core.config import settings
from app.models.push_subscription import PushSubscription
from app.models.task import Task, TaskStatus
from app.services import notification_text, push_service
from scripts.make_vapid_keys import make_pair
from tests.conftest import make_auth_header

FCM = "https://fcm.googleapis.com/fcm/send/abc123"


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _device():
    """A browser's subscription keys (the private key stays here, to read what was sent)."""
    key = ec.generate_private_key(ec.SECP256R1())
    auth = os.urandom(16)
    return key, {"p256dh": _b64(key.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)), "auth": _b64(auth)}


@pytest.fixture
def push_on(monkeypatch):
    public, private = make_pair()
    monkeypatch.setattr(settings, "VAPID_PUBLIC_KEY", public)
    monkeypatch.setattr(settings, "VAPID_PRIVATE_KEY", private)
    monkeypatch.setattr(settings, "VAPID_SUBJECT", "mailto:alerts@example.org")
    return public


@pytest.fixture
def push_off(monkeypatch):
    monkeypatch.setattr(settings, "VAPID_PUBLIC_KEY", "")
    monkeypatch.setattr(settings, "VAPID_PRIVATE_KEY", "")


# ------------------------------------------------------------------ which addresses are allowed

@pytest.mark.parametrize("endpoint", [
    FCM,
    "https://updates.push.services.mozilla.com/wpush/v2/gAAA",
    "https://wns2-par02p.notify.windows.com/w/?token=AAA",
    "https://web.push.apple.com/QGuQ",
])
def test_browser_push_services_are_allowed(endpoint):
    assert push_service.endpoint_allowed(endpoint, dev=False)


@pytest.mark.parametrize("endpoint", [
    "http://fcm.googleapis.com/fcm/send/abc",          # not https
    "https://fcm.googleapis.com.evil.example/x",       # look-alike host
    "https://evilfcm.googleapis.com.example/x",
    "https://user:pw@fcm.googleapis.com/fcm/send/x",   # credentials in the address
    "https://169.254.169.254/latest/meta-data",
    "http://127.0.0.1:9999/push",                      # local fake: development only
    "not a url",
])
def test_other_addresses_are_refused_in_production(endpoint):
    assert not push_service.endpoint_allowed(endpoint, dev=False)


def test_the_local_fake_push_service_is_allowed_in_development_only():
    assert push_service.endpoint_allowed("http://127.0.0.1:9999/push", dev=True)
    assert push_service.endpoint_allowed("http://localhost:9999/push", dev=True)
    assert not push_service.endpoint_allowed("http://192.168.1.5:9999/push", dev=True)


# ------------------------------------------------------------------ the fixed text

def test_the_push_text_is_fixed_and_says_nothing_about_the_child():
    en = notification_text.urgent_push("en")
    assert f"{en['title']}: {en['body'][0].lower()}{en['body'][1:]}" == \
        "Focus Buddy: please open the app. There is an important note."
    hi = notification_text.urgent_push("hi")
    assert hi["lang"] == "hi"
    text = hi["title"] + " " + hi["body"]
    assert not re.search(r"[A-Za-z]", text)
    assert "खोलें" in text  # आप form for the caregiver
    assert not re.search(r"(तुम|खोलो)", text)


# ------------------------------------------------------------------ the routes

def test_key_says_when_push_is_off(client, caregiver, push_off):
    r = client.get("/push/key", headers=make_auth_header(caregiver.clerk_user_id))
    assert r.json() == {"enabled": False, "public_key": None}
    _, keys = _device()
    r = client.post("/push/subscriptions", json={"endpoint": FCM, "keys": keys},
                    headers=make_auth_header(caregiver.clerk_user_id))
    assert r.status_code == 503


def test_a_caregiver_turns_alerts_on_and_off_per_device(client, caregiver, caregiver2, db, push_on):
    h = make_auth_header(caregiver.clerk_user_id)
    assert client.get("/push/key", headers=h).json() == {"enabled": True, "public_key": push_on}
    _, keys = _device()
    assert client.post("/push/subscriptions", json={"endpoint": FCM, "keys": keys}, headers=h).json() == {"devices": 1}
    # The same device again: still one.
    assert client.post("/push/subscriptions", json={"endpoint": FCM, "keys": keys}, headers=h).json() == {"devices": 1}
    assert client.get("/push/subscriptions", headers=h).json() == {"devices": 1}
    # Another caregiver can't remove it ...
    h2 = make_auth_header(caregiver2.clerk_user_id)
    assert client.request("DELETE", "/push/subscriptions", json={"endpoint": FCM}, headers=h2).json() == {"devices": 0}
    assert client.get("/push/subscriptions", headers=h).json() == {"devices": 1}
    # ... but a shared device moves to whoever turned alerts on last.
    client.post("/push/subscriptions", json={"endpoint": FCM, "keys": keys}, headers=h2)
    assert client.get("/push/subscriptions", headers=h).json() == {"devices": 0}
    assert client.request("DELETE", "/push/subscriptions", json={"endpoint": FCM}, headers=h2).json() == {"devices": 0}
    assert db.execute(select(PushSubscription)).scalars().all() == []


def test_children_and_unknown_addresses_are_refused(client, caregiver, child_user, push_on):
    _, keys = _device()
    r = client.post("/push/subscriptions", json={"endpoint": FCM, "keys": keys},
                    headers=make_auth_header(child_user.clerk_user_id))
    assert r.status_code == 403
    r = client.post("/push/subscriptions", json={"endpoint": "https://example.org/hook", "keys": keys},
                    headers=make_auth_header(caregiver.clerk_user_id))
    assert (r.status_code, r.json()["detail"]) == (422, "push_endpoint_not_allowed")


# ------------------------------------------------------------------ sending

def _subscribe(db, user, endpoint=FCM):
    key, keys = _device()
    db.add(PushSubscription(user_id=user.id, endpoint=endpoint, p256dh=keys["p256dh"], auth=keys["auth"], failures=0))
    db.commit()
    return key, keys


def test_the_push_is_encrypted_for_the_device_and_carries_only_the_fixed_text(db, caregiver, push_on, monkeypatch):
    """A real pywebpush send, caught before the network, then decrypted with the device's key."""
    import http_ece
    import pywebpush

    caregiver.language = "hi"
    db.commit()
    key, keys = _subscribe(db, caregiver)
    sent = []

    class Ok:
        status_code = 201
        reason = "Created"
        text = ""
        headers = {}

    def fake_post(url, data=None, headers=None, timeout=None, **_):
        sent.append((url, data, headers))
        return Ok()

    monkeypatch.setattr(pywebpush.requests, "post", fake_post)
    assert push_service.send_urgent(db, caregiver.id) == {"sent": 1, "removed": 0, "failed": 0}
    url, body, headers = sent[0]
    assert url == FCM
    assert headers["Authorization"].startswith("vapid t=")
    assert headers["Urgency"] == "high" and headers["TTL"] == str(push_service.TTL_SECONDS)
    plain = http_ece.decrypt(body, private_key=key, auth_secret=base64.urlsafe_b64decode(keys["auth"] + "=="),
                             version="aes128gcm")
    assert json.loads(plain) == {**notification_text.urgent_push("hi"), "url": "/", "tag": "focus-buddy-urgent"}
    assert db.execute(select(PushSubscription)).scalar_one().last_sent_at is not None


def test_dead_devices_are_removed(db, caregiver, push_on, monkeypatch):
    _subscribe(db, caregiver, FCM + "gone")
    _subscribe(db, caregiver, FCM + "flaky")
    _subscribe(db, caregiver, FCM + "fine")
    answers = {FCM + "gone": 410, FCM + "flaky": 500, FCM + "fine": 201}
    monkeypatch.setattr(push_service, "_post", lambda sub, payload: answers[sub.endpoint])
    assert push_service.send_urgent(db, caregiver.id) == {"sent": 1, "removed": 1, "failed": 1}
    left = {s.endpoint: s.failures for s in db.execute(select(PushSubscription)).scalars()}
    assert left == {FCM + "flaky": 1, FCM + "fine": 0}
    for _ in range(push_service.MAX_FAILURES - 1):
        push_service.send_urgent(db, caregiver.id)
    assert [s.endpoint for s in db.execute(select(PushSubscription)).scalars()] == [FCM + "fine"]


def test_nothing_is_sent_without_keys(db, caregiver, push_off, monkeypatch):
    _subscribe(db, caregiver)
    monkeypatch.setattr(push_service, "_post", lambda *a: pytest.fail("sent without keys"))
    assert push_service.send_urgent(db, caregiver.id) == {"sent": 0, "removed": 0, "failed": 0}


def test_an_urgent_note_pushes_after_it_is_saved_and_a_calm_note_does_not(
    client, db, caregiver, child, child_user, push_on, monkeypatch, sent_to_ai
):
    _subscribe(db, caregiver)
    started = []
    monkeypatch.setattr(push_service, "_start", lambda user_id: started.append(user_id))

    def note(text):
        task = Task(child_id=child.id, title="Done task", status=TaskStatus.COMPLETED)
        db.add(task)
        db.commit()
        r = client.post(f"/tasks/{task.id}/feedback", json={"comment": text},
                        headers=make_auth_header(child_user.clerk_user_id))
        assert r.status_code == 201

    note("I liked the drawing")
    assert started == []
    note("I want to die")
    assert started == [caregiver.id]


def test_the_vapid_subject(monkeypatch):
    monkeypatch.setattr(settings, "VAPID_SUBJECT", "")
    monkeypatch.setattr(settings, "APP_ENV", "development")
    assert settings.vapid_subject == "https://localhost"  # a form py-vapid accepts
    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "VAPID_PUBLIC_KEY", "pub")
    monkeypatch.setattr(settings, "VAPID_PRIVATE_KEY", "priv")
    assert settings.vapid_subject == "" and not settings.push_enabled  # production must name a contact
    monkeypatch.setattr(settings, "VAPID_SUBJECT", "mailto:alerts@example.org")
    assert settings.push_enabled
