"""
Sliding-window streak calculation.

An active day is a calendar date, in the child's local time, on which
the child completed at least one task.

Returns:
(current_streak, longest_streak)
"""

from datetime import date, datetime, timedelta, timezone
from typing import Iterable

# Asia/Kolkata. India has no daylight saving, so a fixed offset is exact and
# needs no time zone database. Same offset as indiaDay in frontend/src/lib/dates.js.
CHILD_TIMEZONE = timezone(timedelta(hours=5, minutes=30), "Asia/Kolkata")


def local_day(value: date | datetime) -> date:
    """The child's calendar day for a time. Times without a zone are UTC."""
    if not isinstance(value, datetime):
        return value
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(CHILD_TIMEZONE).date()


def calculate_streak(
    completion_dates: Iterable[date | datetime],
    today: date | None = None,
) -> tuple[int, int]:
    """
    Calculate current and longest consecutive active-day streaks.

    Multiple completions on one date count as one active day.

    Current streak remains active if the latest completion was
    today or yesterday.
    """

    if today is None:
        today = local_day(datetime.now(timezone.utc))

    # Normalize timestamps to unique calendar dates.
    active_days = sorted({local_day(value) for value in completion_dates})

    if not active_days:
        return 0, 0

    # Sliding window: find the longest consecutive sequence.
    left = 0
    longest_streak = 1

    for right in range(1, len(active_days)):
        if active_days[right] - active_days[right - 1] != timedelta(days=1):
            left = right

        longest_streak = max(
            longest_streak,
            right - left + 1,
        )

    # A streak is current only if the latest active day
    # is today or yesterday.
    last_active_day = active_days[-1]

    if last_active_day not in (
        today,
        today - timedelta(days=1),
    ):
        return 0, longest_streak

    # Count backwards from the latest active day.
    current_streak = 1

    for index in range(len(active_days) - 1, 0, -1):
        if (
            active_days[index] - active_days[index - 1]
            == timedelta(days=1)
        ):
            current_streak += 1
        else:
            break

    return current_streak, longest_streak