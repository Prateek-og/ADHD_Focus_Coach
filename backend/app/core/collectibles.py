"""
The buddy's characters and accessories: which character may wear what, and
how many points unlock each accessory. The backend is the source of truth;
frontend/src/lib/collectibles.js keeps only the art (Rive files, still images).

Characters (Phase 5): the four Rive buddies, all free. Every one has the four
accessories drawn in its file, so each can wear all of them.

Accessory rule: cap and glasses can be worn together, but only one neck item
(scarf or bow) at a time.
"""

ACCESSORY_UNLOCK_POINTS: dict[str, int] = {
    "cap": 0,
    "bow": 0,
    "glasses": 200,
    "scarf": 300,
}
# Head items first, then the neck item.
ACCESSORIES = ("cap", "glasses", "scarf", "bow")
NECK_ITEMS = frozenset({"scarf", "bow"})

# Character id -> accessories it can wear.
CHARACTERS: dict[str, tuple[str, ...]] = {
    "buddy": ACCESSORIES,
    "momo": ACCESSORIES,
    "tara": ACCESSORIES,
    "golu": ACCESSORIES,
}
DEFAULT_CHARACTER = "buddy"
# The Phase 3 companions, retired in Phase 5. A child who had one gets Buddy
# (migration a1b2c3d4e5f7; character_of() covers any row written since).
RETIRED_CHARACTERS = frozenset({"ducky", "robo", "snek", "sobo"})


def character_of(saved: str | None) -> str:
    """The character to show for a saved value: a retired or unknown one is Buddy."""
    return saved if saved in CHARACTERS else DEFAULT_CHARACTER


class AvatarError(ValueError):
    """The look breaks a rule. `locked` is True when only points are missing."""

    def __init__(self, message: str, locked: bool = False):
        super().__init__(message)
        self.locked = locked


def is_unlocked(accessory: str, points: int) -> bool:
    return points >= ACCESSORY_UNLOCK_POINTS[accessory]


def check_avatar(character: str, accessories: list[str], points: int) -> list[str]:
    """The accessories in a fixed order, or AvatarError."""
    if character not in CHARACTERS:
        raise AvatarError(f"Unknown character: {character}")
    if len(set(accessories)) != len(accessories):
        raise AvatarError("An accessory is listed twice.")
    unknown = [a for a in accessories if a not in ACCESSORY_UNLOCK_POINTS]
    if unknown:
        raise AvatarError(f"Unknown accessory: {unknown[0]}")
    if len(NECK_ITEMS.intersection(accessories)) > 1:
        raise AvatarError("Only one neck item (scarf or bow) at a time.")
    not_allowed = [a for a in accessories if a not in CHARACTERS[character]]
    if not_allowed:
        raise AvatarError(f"{character} can't wear {not_allowed[0]}.")
    locked = [a for a in accessories if not is_unlocked(a, points)]
    if locked:
        raise AvatarError(f"{locked[0]} is not unlocked yet.", locked=True)
    return [a for a in ACCESSORIES if a in accessories]
