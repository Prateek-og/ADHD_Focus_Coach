"""
Shared test configuration and fixtures for ADHD Focus Coach backend.
Provides offline, deterministic in-memory database, authentication,
Redis, AI provider, and guardrails mocks.
"""

from __future__ import annotations

import base64
import json
import uuid
from typing import Generator
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.database import Base, get_db
from app.main import app
from app.models.child import Child
from app.models.user import User, UserRole
from app.core.privacy import NOTICE_VERSION


# No background thread in tests: it would use the real database and Gemini.
settings.SAFETY_RECHECK_SECONDS = 0

# ---------------------------------------------------------------------------
# In-memory Database setup
# ---------------------------------------------------------------------------

@pytest.fixture(scope="session")
def engine():
    """Create a single shared in-memory SQLite engine for the test session."""
    test_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    return test_engine


@pytest.fixture
def db(engine) -> Generator[Session, None, None]:
    """Provide a fresh, clean database session with all tables recreated per test."""
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture
def db_session(db: Session) -> Session:
    """Alias for db fixture for backward compatibility."""
    return db


# ---------------------------------------------------------------------------
# Auth helper and Clerk Token Mock
# ---------------------------------------------------------------------------

def make_auth_header(clerk_id: str) -> dict[str, str]:
    """Helper to build a test Bearer token containing the target clerk_id."""
    header = base64.b64encode(json.dumps({"alg": "none", "typ": "JWT"}).encode()).decode()
    payload = base64.b64encode(
        json.dumps({
            "sub": clerk_id,
            "iss": "https://clerk.test",
            "exp": 9999999999,
        }).encode()
    ).decode()
    token = f"{header}.{payload}.signature"
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(autouse=True)
def mock_clerk_auth(monkeypatch):
    """
    Mock Clerk token verification so test Bearer tokens decode deterministically
    without network calls, while still exercising all FastAPI dependency chains.
    """
    def _fake_decode_clerk_token(token: str) -> dict:
        if not token or token == "invalid_token":
            raise HTTPException(status_code=401, detail="Invalid token")
        try:
            parts = token.split(".")
            if len(parts) >= 2:
                payload_b64 = parts[1]
                payload_b64 += "=" * (-len(payload_b64) % 4)
                payload = json.loads(base64.urlsafe_b64decode(payload_b64))
                if not isinstance(payload.get("sub"), str) or not payload["sub"]:
                    raise HTTPException(status_code=401, detail="Token has no valid subject")
                return payload
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=401, detail="Invalid token") from exc
        raise HTTPException(status_code=401, detail="Invalid token format")

    monkeypatch.setattr("app.core.security._decode_clerk_token", _fake_decode_clerk_token)

    # Stub Clerk child user creation/deletion so network isn't called
    monkeypatch.setattr(
        "app.api.child_routes._create_clerk_user",
        lambda username, password, name: f"clerk_created_{uuid.uuid4().hex[:10]}",
    )
    monkeypatch.setattr("app.api.child_routes._delete_clerk_user", lambda clerk_user_id: None)
    monkeypatch.setattr(
        "app.api.child_routes._get_clerk_username",
        lambda clerk_user_id: f"user_of_{clerk_user_id}",
    )
    monkeypatch.setattr(
        "app.core.clerk_tickets.create_sign_in_ticket",
        lambda clerk_user_id: f"ticket_for_{clerk_user_id}",
    )
    monkeypatch.setattr(
        "app.api.child_routes._set_clerk_password",
        lambda clerk_user_id, password: f"user_of_{clerk_user_id}",
    )


# ---------------------------------------------------------------------------
# In-memory Fake Redis Mock
# ---------------------------------------------------------------------------

class FakeRedis:
    """In-memory Redis mock supporting get, set, exists, ping, and rate limit eval."""

    def __init__(self):
        self.data: dict[str, str] = {}

    def ping(self) -> bool:
        return True

    def get(self, key: str) -> str | None:
        return self.data.get(key)

    def set(self, key: str, value: str, ex: int | None = None, nx: bool = False) -> bool | None:
        if nx and key in self.data:
            return None
        self.data[key] = str(value)
        return True

    def exists(self, key: str) -> int:
        return 1 if key in self.data else 0

    def delete(self, *keys: str) -> int:
        count = 0
        for k in keys:
            if k in self.data:
                del self.data[k]
                count += 1
        return count

    def eval(self, script: str, numkeys: int, key: str, *args) -> int:
        current = int(self.data.get(key, 0)) + 1
        self.data[key] = str(current)
        return current


@pytest.fixture(autouse=True)
def mock_redis_and_queues(monkeypatch):
    """Provide fast, isolated in-memory Redis and stub worker queue dispatching."""
    fake_redis = FakeRedis()
    import app.core.redis as redis_mod
    monkeypatch.setattr(redis_mod, "_redis_client", fake_redis)
    monkeypatch.setattr(redis_mod, "get_redis", lambda: fake_redis)

    # Workers / RQ stub
    monkeypatch.setattr("app.workers.queue.schedule_notification", lambda *args, **kwargs: None)
    monkeypatch.setattr("app.workers.queue.cancel_notification_job", lambda *args, **kwargs: None)
    monkeypatch.setattr("app.services.notification_service.schedule_notification", lambda *args, **kwargs: None)
    monkeypatch.setattr("app.services.notification_service.cancel_notification_job", lambda *args, **kwargs: None)


# ---------------------------------------------------------------------------
# AI Provider and Guardrails Mock
# ---------------------------------------------------------------------------

AI_BUDDY_LINES = {
    "en": {
        "task_start": [("You can do this, one bit at a time.", 1), ("Off we go!", 7), ("Small steps win.", 2)],
        "step_done": [("Nice work on that step!", 2), ("One more done!", 2), ("Keep it up!", 1)],
        "break": [("Breathe in, breathe out.", 6), ("Stretch your arms up high.", 6), ("Sip some water.", 6)],
        "still_there": [("Hello again! I am still here.", 7), ("Whenever you are ready.", 5), ("One tiny part now.", 5)],
        "task_done": [("Hooray, all finished!", 3), ("What a great effort!", 3), ("You finished it!", 2)],
        "hard_day": [("Tough tasks take courage.", 5), ("You kept trying. Well done.", 5), ("Time to rest now.", 6)],
    },
    "hi": {
        "task_start": [("धीरे-धीरे सब हो जाएगा।", 1), ("चलो, शुरू करो!", 7), ("छोटे कदम, बड़ी जीत।", 2)],
        "step_done": [("उस कदम पर बढ़िया काम!", 2), ("एक और कदम पूरा!", 2), ("ऐसे ही आगे बढ़ो!", 1)],
        "break": [("गहरी साँस लो।", 6), ("हाथ ऊपर करके खिंचाव करो।", 6), ("थोड़ा पानी पियो।", 6)],
        "still_there": [("नमस्ते! मैं अभी भी यहीं हूँ।", 7), ("जब मन हो, तब शुरू करो।", 5), ("बस एक छोटा हिस्सा करो।", 5)],
        "task_done": [("वाह, सब पूरा हुआ!", 3), ("बहुत अच्छी मेहनत!", 3), ("काम पूरा हो गया!", 2)],
        "hard_day": [("मुश्किल काम में हिम्मत लगती है।", 5), ("कोशिश जारी रही। शाबाश!", 5), ("अब आराम का समय है।", 6)],
    },
}


def ai_line_pack(language: str) -> dict:
    return {moment: [{"text": t, "mood": m} for t, m in lines]
            for moment, lines in AI_BUDDY_LINES[language].items()}


class DeterministicAIProvider:
    """Offline, deterministic AI provider for tests: no Gemini network calls."""

    def generate_json(self, system_prompt: str, user_prompt: str) -> dict:
        if "You are Buddy" in system_prompt:
            return ai_line_pack("hi" if "Devanagari" in system_prompt else "en")
        if "weekly summary for a parent" in system_prompt:
            if "Devanagari" in system_prompt:
                return {"notes": ["इस हफ़्ते अच्छी प्रगति हुई।", "अगले हफ़्ते छोटे ब्रेक आज़माएँ।"]}
            return {"notes": ["Good progress this week.", "Try short breaks next week."]}
        if "remember useful things" in system_prompt:
            if "dinosaur" in user_prompt.lower():
                return {"memories": [{"kind": "likes", "en": "Likes dinosaurs.",
                                      "hi": "उसे डायनासोर पसंद हैं।"}], "concern": False}
            return {"memories": [], "concern": False}
        if "Simplify and clarify" in system_prompt or "refin" in system_prompt.lower():
            return {
                "description": "Try one small, clear part of the step",
                "estimated_minutes": 2,
            }
        if "Split this step into 2" in system_prompt or "decompos" in system_prompt.lower():
            return {
                "steps": [
                    {"description": "Do the first small part", "estimated_minutes": 2},
                    {"description": "Do the second small part", "estimated_minutes": 2},
                ]
            }
        return {
            "steps": [
                {"description": "Gather what you need for the task", "estimated_minutes": 2},
                {"description": "Do the first part of the task", "estimated_minutes": 3},
                {"description": "Check your work and finish up", "estimated_minutes": 2},
            ]
        }


class FakeRailResult:
    def __init__(self, status):
        self.status = status


class FakeGuardrails:
    def __init__(self, blocked: bool = False):
        self.blocked = blocked

    def check(self, messages, rail_types):
        from nemoguardrails.rails.llm.options import RailStatus
        status = RailStatus.BLOCKED if self.blocked else (
            RailStatus.ALLOWED if hasattr(RailStatus, "ALLOWED") else "allowed"
        )
        return FakeRailResult(status)


@pytest.fixture(autouse=True)
def reset_ai_circuit():
    """Each test starts with the Gemini circuit breaker closed (app/ai/circuit.py)."""
    from app.ai import circuit
    circuit.reset()
    yield
    circuit.reset()


class RecordingProvider:
    """Wraps a provider and keeps every prompt sent, for privacy tests."""

    def __init__(self, inner=None, sent=None):
        self.inner = inner or DeterministicAIProvider()
        self.sent = sent if sent is not None else []
        self.last_usage = (100, 50)

    def generate_json(self, system_prompt: str, user_prompt: str) -> dict:
        self.sent.append(system_prompt)
        self.sent.append(user_prompt)
        return self.inner.generate_json(system_prompt, user_prompt)


class RecordingGuardrails:
    """Allows everything and keeps every text the safety check saw."""

    def __init__(self, sent):
        self.sent = sent

    def check(self, messages, rail_types):
        self.sent.extend(m["content"] for m in messages)
        return FakeGuardrails(blocked=False).check(messages, rail_types)


@pytest.fixture
def sent_to_ai(monkeypatch) -> list[str]:
    """Every text that would have gone to Gemini (prompts and safety checks)."""
    import app.services.ai_service as ai_service
    import app.guardrails.guardrails_service as guardrails_mod

    sent: list[str] = []
    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: RecordingProvider(sent=sent))
    monkeypatch.setattr(guardrails_mod, "get_guardrails", lambda: RecordingGuardrails(sent))
    return sent


@pytest.fixture(autouse=True)
def mock_ai_and_guardrails(monkeypatch):
    """Replace external LLM and NeMo Guardrails calls with offline deterministic stubs."""
    import app.services.ai_service as ai_service
    import app.guardrails.guardrails_service as guardrails_mod

    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: DeterministicAIProvider())
    monkeypatch.setattr(guardrails_mod, "get_guardrails", lambda: FakeGuardrails(blocked=False))


# ---------------------------------------------------------------------------
# FastAPI TestClient
# ---------------------------------------------------------------------------

@pytest.fixture
def client(db: Session) -> Generator[TestClient, None, None]:
    """TestClient wired to the test SQLite database session."""
    def _override_get_db():
        try:
            yield db
        finally:
            pass

    app.dependency_overrides[get_db] = _override_get_db

    # Background work (memory notes, insights) opens its own session:
    # give it the test one. TestClient runs background tasks before returning.
    from contextlib import contextmanager
    import app.core.database as database

    @contextmanager
    def _test_session():
        yield db

    original_scope = database.background_session
    database.background_session = _test_session
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    database.background_session = original_scope


# ---------------------------------------------------------------------------
# Standard Domain Entities (Caregivers & Children)
# ---------------------------------------------------------------------------

@pytest.fixture
def caregiver(db: Session) -> User:
    """Primary caregiver user."""
    user = User(clerk_user_id="clerk_cg_primary", role=UserRole.CAREGIVER, consent_version=NOTICE_VERSION)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@pytest.fixture
def caregiver2(db: Session) -> User:
    """Secondary caregiver user for isolation / ownership verification."""
    user = User(clerk_user_id="clerk_cg_secondary", role=UserRole.CAREGIVER, consent_version=NOTICE_VERSION)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@pytest.fixture
def child_user(db: Session) -> User:
    """Primary child user account."""
    user = User(clerk_user_id="clerk_ch_primary", role=UserRole.CHILD)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@pytest.fixture
def child_user2(db: Session) -> User:
    """Secondary child user account."""
    user = User(clerk_user_id="clerk_ch_secondary", role=UserRole.CHILD)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@pytest.fixture
def child(db: Session, caregiver: User, child_user: User) -> Child:
    """Primary child profile linked to caregiver and child_user."""
    child_record = Child(
        caregiver_id=caregiver.id,
        user_id=child_user.id,
        name="Alex Doe",
        age=9,
        class_name="4th Grade",
    )
    db.add(child_record)
    db.commit()
    db.refresh(child_record)
    return child_record


@pytest.fixture
def child2(db: Session, caregiver2: User, child_user2: User) -> Child:
    """Secondary child profile linked to caregiver2 and child_user2."""
    child_record = Child(
        caregiver_id=caregiver2.id,
        user_id=child_user2.id,
        name="Sam Smith",
        age=11,
        class_name="6th Grade",
    )
    db.add(child_record)
    db.commit()
    db.refresh(child_record)
    return child_record
