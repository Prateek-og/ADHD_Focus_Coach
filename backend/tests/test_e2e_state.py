"""scripts/e2e_state.py: the browser tests' helper only ever touches a local database,
and its Hindi check is the app's language rule."""

import importlib.util
from pathlib import Path

import pytest

_spec = importlib.util.spec_from_file_location("e2e_state", Path(__file__).resolve().parents[1] / "scripts" / "e2e_state.py")
e2e_state = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(e2e_state)


@pytest.mark.parametrize("url", [
    "postgresql+psycopg://u:p@127.0.0.1:5432/focusbuddy",
    "postgresql+psycopg://u:p@localhost/focusbuddy",
])
def test_local_databases_are_allowed(url):
    assert e2e_state.is_local(url)


@pytest.mark.parametrize("url", [
    "postgresql+psycopg://u:p@db.abcdefgh.supabase.co:5432/postgres",
    "postgresql+psycopg://u:p@aws-0-ap-south-1.pooler.supabase.com:6543/postgres",
    "postgresql+psycopg://u:p@127.0.0.1.evil.example:5432/x",
    "",
    "not a url",
])
def test_anything_else_is_refused(url):
    assert not e2e_state.is_local(url)


def test_refuses_to_run_against_a_shared_database(monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "DATABASE_URL", "postgresql+psycopg://u:p@db.x.supabase.co:5432/postgres")
    with pytest.raises(SystemExit):
        e2e_state._engine()


def test_hindi_check_follows_the_language_rule():
    assert e2e_state.hindi_problems("चलो, पहला छोटा कदम शुरू करो।\n3 / 4\n✓", "child") == []
    assert e2e_state.hindi_problems("कृपया अपना 4 अंकों का पिन लिखें।", "caregiver") == []
    [latin] = e2e_state.hindi_problems("नमस्ते Asha", "child")
    assert latin.startswith("Latin")
    [other] = e2e_state.hindi_problems("सफलताપూర్వक", "caregiver")
    assert other.startswith("letters of another script")
    assert len(e2e_state.hindi_problems("कृपया लिखें\nआपका दिन", "child")) == 2  # polite verb, आप
    assert e2e_state.hindi_problems("आपका दिन", "caregiver") == []
    [tum] = e2e_state.hindi_problems("तुम्हारा काम", "caregiver")
    assert tum.startswith("तुम")
    # आपस (each other) is not आप; तुमसे is तुम.
    assert e2e_state.hindi_problems("आपस में मिलकर खेलो", "child") == []
    assert len(e2e_state.hindi_problems("मैं तुमसे बात करूँगा", "caregiver")) == 1
