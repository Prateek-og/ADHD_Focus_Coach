import enum
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, String, Text, Index, text
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class TaskStatus(str, enum.Enum):
    PENDING = "PENDING"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class FocusState(str, enum.Enum):
    INITIATED = "INITIATED"
    ACTIVE = "ACTIVE"
    INACTIVE = "INACTIVE"
    BREAK = "BREAK"
    COMPLETED = "COMPLETED"


class SafetyStatus:
    """Result of the safety check on a task's title and description."""

    UNCHECKED = "unchecked"  # older tasks from before this was recorded
    PENDING = "pending"      # not checked yet (Gemini down, or text edited): visible, no AI
    PASSED = "passed"
    BLOCKED = "blocked"      # refused: hidden from the child
    HELD = "held"            # refused, then edited: hidden until the new text passes

    OPEN = (PENDING, HELD)      # the automatic re-check picks these up
    HIDDEN = (BLOCKED, HELD)    # the child can't see these


class Task(Base):
    __tablename__ = "tasks"

    id: Mapped[int] = mapped_column(primary_key=True)

    child_id: Mapped[int] = mapped_column(
        ForeignKey("children.id"),
        nullable=False,
    )

    title: Mapped[str] = mapped_column(
        String(200),
        nullable=False,
    )

    description: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    scheduled_at: Mapped[datetime | None] = mapped_column(
        DateTime,
        nullable=True,
    )

    priority: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )

    # Optional task metadata used by the caregiver UI. All nullable so
    # existing rows remain valid.
    estimated_minutes: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )

    recurrence: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
    )

    reward_points: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )

    status: Mapped[TaskStatus] = mapped_column(
        Enum(TaskStatus),
        default=TaskStatus.PENDING,
        nullable=False,
    )

    current_step_position: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )

    # Where the current steps came from: "ai" (model output, possibly from the
    # AI response cache), "fallback" (generic template after AI failure) or
    # "manual" (supplied by the client). None until the task has steps.
    # The UI only credits the buddy/AI when this is "ai".
    steps_source: Mapped[str | None] = mapped_column(String(16), nullable=True)

    # One of SafetyStatus.
    safety_status: Mapped[str] = mapped_column(
        String(16),
        default=SafetyStatus.UNCHECKED,
        server_default=text("'unchecked'"),
        nullable=False,
    )

    focus_state: Mapped[FocusState] = mapped_column(
        Enum(FocusState),
        default=FocusState.INITIATED,
        nullable=False,
    )

    last_activity_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    # Durable AI adaptation quotas are task-wide, not step-wide.
    refinement_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    decomposition_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # Breaks taken in this task; the limit is the child's max_breaks.
    breaks_used: Mapped[int] = mapped_column(
        Integer, default=0, server_default=text("0"), nullable=False
    )
    # Start of the latest break.
    break_started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False
    )

    # When the task was finished (for the per-day list). Older finished tasks
    # got their last_activity_at in the migration.
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    is_deleted: Mapped[bool] = mapped_column(
    Boolean,
    default=False,
    nullable=False,
    )

    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    @property
    def hidden_from_child(self) -> bool:
        return self.safety_status in SafetyStatus.HIDDEN

    def mark_completed(self) -> None:
        self.status = TaskStatus.COMPLETED
        if self.completed_at is None:
            self.completed_at = datetime.now(timezone.utc)

    def reopen_safety_check(self) -> None:
        """The text needs a (new) check. A hidden task stays hidden until it passes."""
        self.safety_status = SafetyStatus.HELD if self.hidden_from_child else SafetyStatus.PENDING

    # Worker indexes for efficient lookup
    __table_args__ = (
        # Active/inactive task lookup: focus_state + status + last_activity_at
        Index("ix_tasks_focus_status_activity", "focus_state", "status", "last_activity_at"),
        # Child's tasks lookup
        Index("ix_tasks_child_id", "child_id"),
    )
