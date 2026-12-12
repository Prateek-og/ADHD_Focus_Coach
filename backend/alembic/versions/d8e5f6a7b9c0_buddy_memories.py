"""Phase 4 B5: what Buddy remembers about the child (buddy_memories)

Items from the "What helped?" answers are created from the retained feedback
the next time the child sends feedback (feedback_service), not here.

Revision ID: d8e5f6a7b9c0
Revises: c7d4e5f6a8b9
Create Date: 2026-12-13 00:00:04.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "d8e5f6a7b9c0"
down_revision = "c7d4e5f6a8b9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "buddy_memories",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("child_id", sa.Integer(), sa.ForeignKey("children.id"), nullable=False),
        sa.Column("kind", sa.String(length=10), nullable=False),
        sa.Column("text_en", sa.String(length=120), nullable=False),
        sa.Column("text_hi", sa.String(length=200), nullable=False),
        sa.Column("source", sa.String(length=10), nullable=False),
        sa.Column("code", sa.String(length=20), nullable=True),
        sa.Column("feedback_id", sa.Integer(), sa.ForeignKey("feedback.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_buddy_memories_child_id", "buddy_memories", ["child_id"])


def downgrade() -> None:
    op.drop_index("ix_buddy_memories_child_id", table_name="buddy_memories")
    op.drop_table("buddy_memories")
