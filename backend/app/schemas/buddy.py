from typing import Literal

from pydantic import BaseModel


class BuddyLine(BaseModel):
    text: str
    # Rive mood number: 0 idle, 1 encouraging, 2 happy, 3 celebrate,
    # 4 thinking, 5 supportive, 6 calm, 7 wave.
    mood: int
    source: Literal["ai", "fallback"]


class BuddyLinePackResponse(BaseModel):
    task_id: int
    language: Literal["en", "hi"]
    source: Literal["ai", "fallback"]
    # True when this task was hard (2+ "I'm stuck", every break used, or a
    # Hard / Very hard answer): Done shows a hard_day line.
    task_was_hard: bool
    lines: dict[str, list[BuddyLine]]


class BuddyTodayResponse(BaseModel):
    # 2 or more hard tasks finished today (India day).
    hard_day: bool
    line: BuddyLine | None = None
