"""Owner's rule: the child's name and other personal details never go to Gemini
(app/ai/privacy.py). Covers every AI feature; later features add their own case
to test_nothing_personal_reaches_gemini."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.ai import privacy
from app.models.child import Child
from app.models.task import FocusState, Task
from app.models.task_step import TaskStep, TaskStepStatus
from app.models.user import User
from tests.conftest import make_auth_header

PERSONAL = ("Alex", "Doe", "98765", "alex@example.com", "560001", "example.com")


def test_scrub_removes_the_name_in_any_case_and_whole_words_only():
    names = privacy.name_words("Alex Doe")
    assert privacy.scrub("Help ALEX pack alex's bag. Doe!", names) == (
        "Help the child pack the child's bag. the child!"
    )
    # Not inside other words.
    assert privacy.scrub("Alexander and Doesn't", names) == "Alexander and Doesn't"


def test_scrub_handles_devanagari_names():
    names = privacy.name_words("आरव")
    assert privacy.scrub("आरव का बैग तैयार करो", names) == "बच्चा का बैग तैयार करो"
    # A word that only starts with the name is left alone.
    assert privacy.scrub("आरवी", names) == "आरवी"


def test_scrub_removes_contact_details_but_keeps_small_numbers():
    text = ("Call +91 98765 43210 or mail alex@example.com, see https://example.com/x "
            "or @alex_d. PIN 560001. Do sums 1 to 10 on page 12.")
    out = privacy.scrub(text)
    for secret in ("98765", "alex@example.com", "example.com", "@alex_d", "560001"):
        assert secret not in out
    assert "sums 1 to 10 on page 12" in out


@pytest.mark.parametrize("age, band", [
    (None, "6 to 11"), (5, "under 6"), (6, "6 to 8"), (8, "6 to 8"), (9, "9 to 11"),
    (11, "9 to 11"), (12, "12 to 14"), (14, "12 to 14"), (15, "15 or older"),
])
def test_age_band(age, band):
    assert privacy.age_band(age) == band


def _assert_nothing_personal(sent: list[str], child: Child):
    assert sent, "nothing reached the fake Gemini"
    blob = "\n".join(sent)
    for secret in PERSONAL:
        assert secret.lower() not in blob.lower(), f"{secret!r} was sent to Gemini"
    # Exact age is never sent; the band is.
    assert f"age: {child.age}" not in blob.lower()


def _child_with_personal_task(db: Session, child: Child) -> Task:
    task = Task(
        child_id=child.id,
        title="Help Alex pack the bag",
        description="Alex: call +91 98765 43210 or alex@example.com, PIN 560001",
    )
    db.add(task); db.commit()
    return task


def test_nothing_personal_reaches_gemini_breakdown(client: TestClient, caregiver: User,
                                                   child: Child, db: Session, sent_to_ai):
    task = _child_with_personal_task(db, child)
    r = client.post(f"/tasks/{task.id}/breakdown", headers=make_auth_header(caregiver.clerk_user_id))
    assert r.status_code == 200
    _assert_nothing_personal(sent_to_ai, child)
    assert any("age group: 9 to 11" in text for text in sent_to_ai)


@pytest.mark.parametrize("reason", ["TOO_HARD", "TOO_LONG"])
def test_nothing_personal_reaches_gemini_stuck(reason, client: TestClient, child_user: User,
                                               child: Child, db: Session, sent_to_ai):
    task = Task(child_id=child.id, title="Bag", focus_state=FocusState.ACTIVE,
                current_step_position=1, safety_status="passed")
    db.add(task); db.commit()
    step = TaskStep(task_id=task.id, position=1, estimated_minutes=4,
                    description="Give Alex's note to Doe at alex@example.com",
                    status=TaskStepStatus.IN_PROGRESS)
    db.add(step); db.commit()
    r = client.post(f"/tasks/{task.id}/steps/{step.id}/stuck",
                    json={"reason": reason, "expected_step_position": 1},
                    headers=make_auth_header(child_user.clerk_user_id))
    assert r.status_code == 200
    _assert_nothing_personal(sent_to_ai, child)


def test_nothing_personal_reaches_gemini_safety_recheck(db: Session, child: Child, sent_to_ai):
    from datetime import datetime, timedelta, timezone
    from app.services.safety_recheck import recheck_open_tasks

    task = _child_with_personal_task(db, child)
    task.safety_status = "pending"
    task.created_at = datetime.now(timezone.utc) - timedelta(hours=1)
    db.commit()
    assert recheck_open_tasks(db) == 1
    _assert_nothing_personal(sent_to_ai, child)


def test_nothing_personal_reaches_gemini_buddy_lines(client: TestClient, child_user: User,
                                                     child: Child, db: Session, sent_to_ai):
    task = _child_with_personal_task(db, child)
    task.safety_status = "passed"
    task.steps_source = "manual"  # so the input check runs too
    db.add(TaskStep(task_id=task.id, position=1, description="Ask Doe for Alex's book",
                    estimated_minutes=2, status=TaskStepStatus.PENDING))
    db.commit()
    r = client.get(f"/tasks/{task.id}/buddy-lines", headers=make_auth_header(child_user.clerk_user_id))
    assert r.status_code == 200
    _assert_nothing_personal(sent_to_ai, child)
    assert any("You are Buddy" in text for text in sent_to_ai)
