"""The fixed word check of the child's note, the fixed replies, and the caregiver's alerts."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.child import Child
from app.models.child_text_alert import ChildTextAlert, SafetyFalseAlarm
from app.models.feedback import Feedback
from app.models.notification import Notification
from app.models.task import Task, TaskStatus
from app.models.user import User
from app.safety import child_text, replies
from tests.conftest import make_auth_header
from tests.data.child_text_corpus import SHOULD_ALERT, SHOULD_NOT_ALERT


@pytest.mark.parametrize("text, level, category", SHOULD_ALERT)
def test_corpus_should_alert(text, level, category):
    result = child_text.screen(text)
    assert (result.level, result.category) == (level, category), result


@pytest.mark.parametrize("text", SHOULD_NOT_ALERT)
def test_corpus_should_not_alert(text):
    assert child_text.screen(text).level is None, child_text.screen(text)


def test_corpus_covers_every_category_and_script():
    categories = {c for _, _, c in SHOULD_ALERT}
    assert categories == {"self_harm", "being_hurt", "hurting_others", "running_away", "distress", "bullying"}
    devanagari = [t for t, _, _ in SHOULD_ALERT if any("ऀ" <= ch <= "ॿ" for ch in t)]
    assert len(devanagari) >= 20 and len(SHOULD_ALERT) - len(devanagari) >= 60
    assert len(SHOULD_ALERT) >= 100 and len(SHOULD_NOT_ALERT) >= 100


def test_normalize():
    assert child_text.normalize("I'm  SOOO   sad!!! k1ll") == " im so sad kill "
    assert child_text.normalize("मैं मर जाऊँगा।") == " मैं मर जाऊंगा "


def test_urgent_beats_watch_in_the_same_note():
    assert child_text.screen("nobody loves me and I want to die").level == child_text.URGENT


# ------------------------------------------------------------------ the feedback flow

def _done_task(db: Session, child: Child) -> Task:
    task = Task(child_id=child.id, title="Done task", status=TaskStatus.COMPLETED)
    db.add(task); db.commit()
    return task


def _send(client, child_user, task, comment, **answers):
    return client.post(f"/tasks/{task.id}/feedback", json={"comment": comment, **answers},
                       headers=make_auth_header(child_user.clerk_user_id))


@pytest.mark.parametrize("language", ["en", "hi"])
def test_urgent_note_gets_the_fixed_reply_and_alerts_the_caregiver(
    language, client, caregiver, child_user, child, db, sent_to_ai
):
    child.language = language
    caregiver.language = "hi" if language == "en" else "en"  # the caregiver reads their own language
    db.commit()
    r = _send(client, child_user, _done_task(db, child), "I want to die")
    assert r.status_code == 201
    reply = r.json()["reply"]
    assert reply == {"code": "worry_urgent", "text": replies.child_reply("urgent", language), "mood": 5}
    assert "1098" in reply["text"]

    alert = db.execute(select(ChildTextAlert)).scalar_one()
    assert (alert.level, alert.category, alert.source, alert.text) == (
        "urgent", "self_harm", "word_check", "I want to die")
    note = db.execute(select(Notification)).scalar_one()
    assert note.user_id == caregiver.id and note.message_key == "notify.msg.CHILD_WORRY"
    assert note.message_params == {"alert_id": alert.id}
    assert replies.helplines(caregiver.language) in note.message
    assert "I want to die" not in note.message  # the note itself is only in the alert
    assert sent_to_ai == []  # nothing went to Gemini


def test_watch_note_gets_the_kind_reply_and_no_notification(client, child_user, child, db, sent_to_ai):
    r = _send(client, child_user, _done_task(db, child), "nobody plays with me", task_difficulty="JUST_OKAY")
    assert r.json()["reply"]["code"] == "worry_watch"
    assert r.json()["reply"]["text"] == replies.child_reply("watch", "en")
    assert db.execute(select(ChildTextAlert)).scalar_one().level == "watch"
    assert db.execute(select(Notification)).scalars().all() == []
    assert sent_to_ai == []


def test_ordinary_note_has_no_reply_and_no_alert(client, child_user, child, db):
    r = _send(client, child_user, _done_task(db, child), "I killed it in the spelling test!")
    assert r.status_code == 201
    assert r.json()["reply"] is None
    assert r.json()["comment"] == "I killed it in the spelling test!"
    assert db.execute(select(ChildTextAlert)).scalars().all() == []


@pytest.mark.parametrize("body, code", [
    ({"comment": "   "}, 422),                    # empty note and no answer
    ({"comment": "x" * 201}, 422),                # too long
    ({"comment": "Music helped"}, 201),           # a note alone is enough
])
def test_note_validation(body, code, client, child_user, child, db):
    r = client.post(f"/tasks/{_done_task(db, child).id}/feedback", json=body,
                    headers=make_auth_header(child_user.clerk_user_id))
    assert r.status_code == code


def test_alert_survives_feedback_pruning(client, child_user, child, db):
    _send(client, child_user, _done_task(db, child), "everyone hates me")
    for _ in range(11):  # only the latest 10 feedback rows are kept
        _send(client, child_user, _done_task(db, child), None, task_difficulty="JUST_OKAY")
    assert db.execute(select(Feedback).where(Feedback.comment.is_not(None))).scalars().all() == []
    assert db.execute(select(ChildTextAlert)).scalar_one().text == "everyone hates me"


# ------------------------------------------------------------------ the caregiver's view

def test_caregiver_lists_and_marks_alerts(client, caregiver, child_user, child, db):
    caregiver.language = "hi"; db.commit()
    _send(client, child_user, _done_task(db, child), "my dad hits me")
    h = make_auth_header(caregiver.clerk_user_id)
    body = client.get(f"/children/{child.id}/alerts", headers=h).json()
    assert body["helplines"] == replies.helplines("hi")
    (alert,) = body["alerts"]
    assert (alert["level"], alert["category"], alert["status"]) == ("urgent", "being_hurt", "new")

    assert client.post(f"/children/{child.id}/alerts/{alert['id']}/seen", headers=h).status_code == 204
    assert client.get(f"/children/{child.id}/alerts", headers=h).json()["alerts"][0]["status"] == "seen"

    assert client.post(f"/children/{child.id}/alerts/{alert['id']}/not-a-worry", headers=h).status_code == 204
    counter = db.execute(select(SafetyFalseAlarm)).scalar_one()
    assert counter.pattern.startswith("being_hurt#") and counter.count == 1
    # Twice is counted once.
    client.post(f"/children/{child.id}/alerts/{alert['id']}/not-a-worry", headers=h)
    db.refresh(counter)
    assert counter.count == 1

    assert client.delete(f"/children/{child.id}/alerts/{alert['id']}", headers=h).status_code == 204
    assert client.get(f"/children/{child.id}/alerts", headers=h).json()["alerts"] == []


def test_alert_access(client, caregiver2, child_user, child, db):
    _send(client, child_user, _done_task(db, child), "I want to die")
    alert_id = db.execute(select(ChildTextAlert.id)).scalar_one()
    other = make_auth_header(caregiver2.clerk_user_id)
    assert client.get(f"/children/{child.id}/alerts", headers=other).status_code == 404
    assert client.post(f"/children/{child.id}/alerts/{alert_id}/seen", headers=other).status_code == 404
    kid = make_auth_header(child_user.clerk_user_id)
    assert client.get(f"/children/{child.id}/alerts", headers=kid).status_code == 403


def test_the_child_never_sees_the_alert_notification(client, child_user, child, db):
    _send(client, child_user, _done_task(db, child), "I want to die")
    notes = client.get("/notifications", headers=make_auth_header(child_user.clerk_user_id)).json()
    assert notes == []
