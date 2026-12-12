import enum
from datetime import datetime, timezone
from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator

from app.models.task import FocusState, TaskStatus
from app.models.task_step import TaskStepStatus

# Legacy frontend priority labels -> stored integer priority.
PRIORITY_MAP = {
    "LOW": 1,
    "NORMAL": 2,
    "HIGH": 3,
}


def _normalize_priority(value):
    """Accept integers (0-3) and legacy string labels (LOW/NORMAL/HIGH)."""
    if isinstance(value, str):
        key = value.strip().upper()
        if key in PRIORITY_MAP:
            return PRIORITY_MAP[key]
        try:
            return int(key)
        except ValueError as exc:
            raise ValueError(
                "Priority must be LOW, NORMAL, HIGH, or an integer"
            ) from exc
    return value


def _to_utc_naive(value: datetime | None) -> datetime | None:
    """The DB column has no zone and always holds UTC: convert, then drop the zone."""
    if value is None or value.tzinfo is None:
        return value
    return value.astimezone(timezone.utc).replace(tzinfo=None)


class TaskStepCreate(BaseModel):
    description: str = Field(min_length=1, max_length=500)
    estimated_minutes: int = Field(default=5, ge=1, le=60)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Step description cannot be empty")
        return value


class TaskCreate(BaseModel):
    child_id: int | None = None
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    scheduled_at: datetime | None = Field(
        default=None,
        validation_alias=AliasChoices("scheduled_at", "scheduled_time"),
    )
    priority: int = Field(default=0, ge=0, le=3)
    estimated_minutes: int | None = Field(default=None, ge=1, le=180)
    recurrence: str | None = Field(default=None, max_length=50)
    reward_points: int | None = Field(default=None, ge=0, le=100)
    # Optional deterministic steps. When omitted, the caregiver can still use
    # POST /tasks/{id}/breakdown to generate them with AI.
    steps: list[TaskStepCreate] | None = Field(default=None, max_length=20)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Title cannot be empty")
        return value

    @field_validator("priority", mode="before")
    @classmethod
    def normalize_priority(cls, value):
        return _normalize_priority(value)

    @field_validator("scheduled_at")
    @classmethod
    def scheduled_at_in_utc(cls, value):
        return _to_utc_naive(value)


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    scheduled_at: datetime | None = Field(
        default=None,
        validation_alias=AliasChoices("scheduled_at", "scheduled_time"),
    )
    priority: int | None = Field(default=None, ge=0, le=3)
    estimated_minutes: int | None = Field(default=None, ge=1, le=180)
    recurrence: str | None = Field(default=None, max_length=50)
    reward_points: int | None = Field(default=None, ge=0, le=100)
    status: TaskStatus | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value):
        if value is not None:
            value = value.strip()
            if not value:
                raise ValueError("Title cannot be empty")
        return value

    @field_validator("priority", mode="before")
    @classmethod
    def normalize_priority(cls, value):
        return _normalize_priority(value)

    @field_validator("scheduled_at")
    @classmethod
    def scheduled_at_in_utc(cls, value):
        return _to_utc_naive(value)

    @field_validator("title", "priority", "status", mode="before")
    @classmethod
    def reject_null_values(cls, value):
        if value is None:
            raise ValueError("This field cannot be null")
        return value


class TaskStepResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    task_id: int
    position: int
    description: str
    estimated_minutes: int
    status: TaskStepStatus
    adaptation_count: int = 0


class TaskResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    child_id: int
    title: str
    description: str | None
    scheduled_at: datetime | None
    priority: int
    estimated_minutes: int | None
    recurrence: str | None
    reward_points: int | None
    status: TaskStatus
    current_step_position: int | None
    focus_state: FocusState
    last_activity_at: datetime | None
    steps_source: str | None = None
    completed_at: datetime | None = None
    # unchecked | pending | passed | blocked | held (app/models/task.py SafetyStatus)
    safety_status: str = "unchecked"


class TaskWithStepsResponse(TaskResponse):
    steps: list[TaskStepResponse] = []


class StepCompleteRequest(BaseModel):
    expected_step_position: int


class StepCompleteResultEnum(str, enum.Enum):
    NEXT_STEP = "NEXT_STEP"
    TASK_COMPLETED = "TASK_COMPLETED"


class TaskStepCompleteResponse(BaseModel):
    result: StepCompleteResultEnum
    task_id: int
    completed_step_id: int
    next_step_position: int | None
    task_status: TaskStatus
    focus_state: FocusState
    current_step: TaskStepResponse | None = None


class FocusStateResponse(BaseModel):
    task_id: int
    focus_state: FocusState
    task_status: TaskStatus
    current_step_position: int | None
    current_step: TaskStepResponse | None = None
    last_activity_at: datetime | None = None
    inactivity_threshold_seconds: int
    break_started_at: datetime | None = None
    break_duration_seconds: int | None = None
    breaks_left: int


class StuckReasonEnum(str, enum.Enum):
    TOO_HARD = "TOO_HARD"
    TOO_LONG = "TOO_LONG"
    CONFUSED = "CONFUSED"
    NEED_BREAK = "NEED_BREAK"


class StuckOutcomeEnum(str, enum.Enum):
    REFINE = "REFINE"
    DECOMPOSE = "DECOMPOSE"
    BREAK = "BREAK"


class StepStuckRequest(BaseModel):
    reason: StuckReasonEnum | str
    expected_step_position: int


class StepStuckResponse(BaseModel):
    outcome: StuckOutcomeEnum
    task_id: int
    step_id: int
    message: str
    updated_step: TaskStepResponse | None = None
    new_steps: list[TaskStepResponse] | None = None
    focus_state: FocusState