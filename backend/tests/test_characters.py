"""Phase 5a: the four Rive buddies, the accessory rule, and retiring the old companions."""
import importlib.util
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core import collectibles
from app.models.child import Child
from app.models.task import Task, TaskStatus
from app.models.user import User
from tests.conftest import make_auth_header

NEW = ["buddy", "momo", "tara", "golu"]
OLD = ["ducky", "robo", "snek", "sobo"]


def _migration():
    path = Path(__file__).resolve().parents[1] / "alembic" / "versions" / "a1b2c3d4e5f7_retire_old_characters.py"
    spec = importlib.util.spec_from_file_location("retire_old_characters", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _points(db: Session, child: Child, points: int) -> None:
    db.add(Task(child_id=child.id, title="Reward", status=TaskStatus.COMPLETED,
                reward_points=max(0, points - 40)))
    db.commit()


def test_only_the_four_buddies_all_free_all_accessories():
    assert list(collectibles.CHARACTERS) == NEW
    for name in NEW:
        assert collectibles.CHARACTERS[name] == ("cap", "glasses", "scarf", "bow")
    assert not set(OLD) & set(collectibles.CHARACTERS)


@pytest.mark.parametrize("accessories, ok", [
    (["cap", "glasses"], True),             # head items together
    (["cap", "glasses", "scarf"], True),    # plus one neck item
    (["cap", "glasses", "bow"], True),
    (["scarf", "bow"], False),              # never two neck items
    (["cap", "scarf", "bow"], False),
])
def test_accessory_rule(accessories, ok):
    for name in NEW:
        if ok:
            assert collectibles.check_avatar(name, accessories, 1000) == [a for a in collectibles.ACCESSORIES if a in accessories]
        else:
            with pytest.raises(collectibles.AvatarError, match="neck"):
                collectibles.check_avatar(name, accessories, 1000)


@pytest.mark.parametrize("old", OLD)
def test_old_companions_are_refused_and_shown_as_buddy(old):
    with pytest.raises(collectibles.AvatarError):
        collectibles.check_avatar(old, [], 1000)
    assert collectibles.character_of(old) == "buddy"
    assert collectibles.character_of(None) == "buddy"
    assert collectibles.character_of("momo") == "momo"


def test_every_buddy_can_be_saved_with_head_items_and_a_neck_item(
        client: TestClient, child_user: User, child: Child, db: Session):
    h = make_auth_header(child_user.clerk_user_id)
    url = f"/children/{child.id}/avatar"
    _points(db, child, 300)
    for name in NEW:
        r = client.put(url, json={"character": name, "accessories": ["scarf", "glasses", "cap"]}, headers=h)
        assert r.status_code == 200, r.text
        assert r.json() == {"character": name, "accessories": ["cap", "glasses", "scarf"]}
    assert client.put(url, json={"character": "golu", "accessories": ["scarf", "bow"]}, headers=h).status_code == 422
    for old in OLD:
        assert client.put(url, json={"character": old, "accessories": []}, headers=h).status_code == 422


def test_a_saved_old_companion_is_read_as_buddy(client: TestClient, child_user: User, child: Child, db: Session):
    child.avatar_character, child.avatar_accessories = "robo", ["cap"]
    db.commit()
    r = client.get(f"/children/{child.id}/avatar", headers=make_auth_header(child_user.clerk_user_id))
    assert r.json() == {"character": "buddy", "accessories": ["cap"]}


def test_market_lists_the_four_buddies(client: TestClient, child_user: User, child: Child):
    body = client.get("/market", headers=make_auth_header(child_user.clerk_user_id)).json()
    assert [c["id"] for c in body["characters"]] == NEW


def test_migration_gives_old_companions_buddy_and_keeps_the_rest(db: Session, caregiver: User, child: Child):
    looks = {"ducky": ["cap"], "sobo": [], "momo": ["bow"], "golu": None, None: None}
    kids = []
    for i, (character, accessories) in enumerate(looks.items()):
        kid = Child(name=f"Kid {i}", age=8, class_name="3rd Grade", caregiver_id=caregiver.id, avatar_character=character,
                    avatar_accessories=accessories)
        db.add(kid)
        kids.append(kid)
    db.commit()
    changed = _migration().retire_old_characters(db.connection())
    db.commit()
    for kid in kids:
        db.refresh(kid)
    assert changed == 2
    assert [k.avatar_character for k in kids] == ["buddy", "buddy", "momo", "golu", None]
    assert [k.avatar_accessories for k in kids] == [["cap"], [], ["bow"], None, None]
