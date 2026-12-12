"""Phase 4 B4: the child's note (feedback.comment), alerts about worrying notes, false-alarm counts

Revision ID: c7d4e5f6a8b9
Revises: b6c3d4e5f7a8
Create Date: 2026-12-13 00:00:03.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "c7d4e5f6a8b9"
down_revision = "b6c3d4e5f7a8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("feedback", sa.Column("comment", sa.String(length=200), nullable=True))
    op.create_table(
        "child_text_alerts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("child_id", sa.Integer(), sa.ForeignKey("children.id"), nullable=False),
        sa.Column("feedback_id", sa.Integer(), sa.ForeignKey("feedback.id", ondelete="SET NULL"), nullable=True),
        sa.Column("level", sa.String(length=10), nullable=False),
        sa.Column("category", sa.String(length=20), nullable=False),
        sa.Column("source", sa.String(length=16), nullable=False),
        sa.Column("pattern", sa.String(length=40), nullable=True),
        sa.Column("text", sa.String(length=300), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_child_text_alerts_child_id", "child_text_alerts", ["child_id"])
    op.create_table(
        "safety_false_alarms",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("pattern", sa.String(length=40), nullable=False, unique=True),
        sa.Column("count", sa.Integer(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("safety_false_alarms")
    op.drop_index("ix_child_text_alerts_child_id", table_name="child_text_alerts")
    op.drop_table("child_text_alerts")
    op.drop_column("feedback", "comment")
