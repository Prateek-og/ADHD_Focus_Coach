"""Phase 4 B2: avatar per child, per-reader read marks, completion time, one feedback per task

- children.avatar_character / avatar_accessories: the buddy's look.
- notification_reads: who has read which notification.
- tasks.completed_at: finished tasks get last_activity_at (the time used for
  the streak so far).
- feedback: duplicates per (child, task) are removed, keeping the newest
  one, then a unique key stops new ones.

Revision ID: a5b2c3d4e6f7
Revises: f4a1c2d3e5b6
Create Date: 2026-12-13 00:00:01.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "a5b2c3d4e6f7"
down_revision = "f4a1c2d3e5b6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("children", sa.Column("avatar_character", sa.String(length=20), nullable=True))
    op.add_column("children", sa.Column("avatar_accessories", sa.JSON(), nullable=True))

    op.create_table(
        "notification_reads",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("notification_id", sa.Integer(), sa.ForeignKey("notifications.id"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("read_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("notification_id", "user_id", name="uq_notification_reads_notification_user"),
    )

    op.add_column("tasks", sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True))
    op.execute(
        "UPDATE tasks SET completed_at = last_activity_at "
        "WHERE status = 'COMPLETED' AND completed_at IS NULL"
    )

    op.execute(
        "DELETE FROM feedback f USING feedback g "
        "WHERE f.child_id = g.child_id AND f.task_id = g.task_id "
        "AND (f.created_at, f.id) < (g.created_at, g.id)"
    )
    op.create_unique_constraint("uq_feedback_child_task", "feedback", ["child_id", "task_id"])


def downgrade() -> None:
    op.drop_constraint("uq_feedback_child_task", "feedback", type_="unique")
    op.drop_column("tasks", "completed_at")
    op.drop_table("notification_reads")
    op.drop_column("children", "avatar_accessories")
    op.drop_column("children", "avatar_character")
