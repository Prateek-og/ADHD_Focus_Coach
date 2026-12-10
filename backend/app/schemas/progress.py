from datetime import datetime
from pydantic import BaseModel, ConfigDict


# child_id is None and has_child is False for a caregiver who has not added
# a child yet: that is an empty report, not an error.
class StreakResponse(BaseModel):
    child_id: int | None
    has_child: bool = True
    current_streak: int
    longest_streak: int


class ProgressSummaryResponse(BaseModel):
    child_id: int | None
    has_child: bool = True
    tasks_completed: int
    tasks_total: int
    steps_completed: int
    points: int = 0
    current_streak: int
    longest_streak: int
    completion_rate: float
    recent_summary: str | None = None


class ProgressResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    child_id: int | None
    has_child: bool = True
    tasks_completed: int
    tasks_total: int
    steps_completed: int
    current_streak: int
    longest_streak: int
    average_completion_minutes: float
    recent_summary: str | None = None
    updated_at: datetime | None
