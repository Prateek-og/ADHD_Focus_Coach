"""
Web push to the caregiver's devices when the child's note is URGENT (Phase 6).

- The text is fixed (notification_text.URGENT_PUSH, the caregiver's language) and never
  contains the child's words or name: phones show it on the lock screen.
- Sent after the alert is committed, in a background thread, so the child's request never
  waits for a push service.
- Only to known browser push services (endpoint_allowed); in development also to
  http://127.0.0.1 or localhost, for the browser tests' fake push service.
- A subscription the push service calls gone (404/410) is removed at once; one that keeps
  failing for other reasons after MAX_FAILURES tries.
- Without VAPID keys (settings.push_enabled) nothing is sent; the in-app banner works anyway.
"""

import json
import logging
import threading
from datetime import datetime
from urllib.parse import urlsplit

from sqlalchemy import event, func, select
from sqlalchemy.orm import Session

import app.core.database as database
from app.core.config import settings
from app.models.push_subscription import PushSubscription
from app.models.user import User
from app.services import notification_text

log = logging.getLogger(__name__)

GONE = {404, 410}
MAX_FAILURES = 5
TTL_SECONDS = 24 * 3600
# The push services of Chrome / Android / Samsung / Opera (FCM), Firefox, Edge and Safari / iPhone.
PUSH_HOSTS = ("fcm.googleapis.com", "push.services.mozilla.com", "notify.windows.com", "push.apple.com")


def endpoint_allowed(endpoint: str, *, dev: bool | None = None) -> bool:
    dev = settings.is_dev if dev is None else dev
    try:
        parts = urlsplit(endpoint)
        host = (parts.hostname or "").lower()
    except ValueError:
        return False
    if parts.username or parts.password:
        return False
    if parts.scheme == "https" and any(host == h or host.endswith("." + h) for h in PUSH_HOSTS):
        return True
    return bool(dev) and parts.scheme == "http" and host in ("127.0.0.1", "localhost")


def device_count(db: Session, user_id: int) -> int:
    return db.execute(
        select(func.count()).select_from(PushSubscription).where(PushSubscription.user_id == user_id)
    ).scalar_one()


def save_subscription(db: Session, user: User, endpoint: str, p256dh: str, auth: str) -> None:
    """Adds this device, or takes it over (a shared device moves to whoever turned alerts on last)."""
    sub = db.execute(select(PushSubscription).where(PushSubscription.endpoint == endpoint)).scalar_one_or_none()
    if sub is None:
        db.add(PushSubscription(user_id=user.id, endpoint=endpoint, p256dh=p256dh, auth=auth, failures=0))
    else:
        sub.user_id, sub.p256dh, sub.auth, sub.failures = user.id, p256dh, auth, 0
    db.commit()


def remove_subscription(db: Session, user: User, endpoint: str) -> None:
    sub = db.execute(
        select(PushSubscription).where(PushSubscription.endpoint == endpoint, PushSubscription.user_id == user.id)
    ).scalar_one_or_none()
    if sub is not None:
        db.delete(sub)
        db.commit()


def _post(sub: PushSubscription, payload: str) -> int | None:
    """The push service's HTTP status, or None if it could not be reached."""
    from pywebpush import WebPushException, webpush

    try:
        r = webpush(
            {"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}},
            data=payload,
            vapid_private_key=settings.VAPID_PRIVATE_KEY.strip(),
            vapid_claims={"sub": settings.vapid_subject},  # a new dict each time: webpush adds aud/exp
            ttl=TTL_SECONDS,
            timeout=10,
            headers={"Urgency": "high"},
        )
        return r.status_code
    except WebPushException as err:
        return err.response.status_code if err.response is not None else None
    except Exception as err:  # noqa: BLE001  (a push never breaks anything else)
        log.warning("Push to a device failed: %s", type(err).__name__)
        return None


def send_urgent(db: Session, user_id: int) -> dict:
    """Sends the fixed urgent-note push to every device of this caregiver; returns counts."""
    out = {"sent": 0, "removed": 0, "failed": 0}
    if not settings.push_enabled:
        return out
    user = db.get(User, user_id)
    subs = list(db.execute(select(PushSubscription).where(PushSubscription.user_id == user_id)).scalars())
    if not subs:
        return out
    payload = json.dumps(
        {**notification_text.urgent_push(user.language if user else "en"), "url": "/", "tag": "focus-buddy-urgent"},
        ensure_ascii=False,
    )
    for sub in subs:
        status = _post(sub, payload)
        if status is not None and 200 <= status < 300:
            sub.failures, sub.last_sent_at = 0, datetime.utcnow()
            out["sent"] += 1
        elif status in GONE:
            db.delete(sub)
            out["removed"] += 1
        else:
            sub.failures = (sub.failures or 0) + 1
            out["failed"] += 1
            if sub.failures >= MAX_FAILURES:
                db.delete(sub)
                out["removed"] += 1
    db.commit()
    if out["failed"] or out["removed"]:
        log.info("Urgent push: %s", out)
    return out


def _run(user_id: int) -> None:
    try:
        with database.background_session() as db:
            send_urgent(db, user_id)
    except Exception:  # noqa: BLE001
        log.exception("Urgent push failed")


def _start(user_id: int) -> None:
    threading.Thread(target=_run, args=(user_id,), daemon=True, name="urgent-push").start()


def send_urgent_after_commit(db: Session, user_id: int) -> None:
    """Called while the alert is being stored: the push goes out once it is committed."""
    if not settings.push_enabled:
        return
    event.listen(db, "after_commit", lambda _session: _start(user_id), once=True)
