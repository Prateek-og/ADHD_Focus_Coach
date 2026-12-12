"""Phase 4 B3: stored Buddy line packs (one per task)

Revision ID: b6c3d4e5f7a8
Revises: a5b2c3d4e6f7
Create Date: 2026-12-13 00:00:02.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "b6c3d4e5f7a8"
down_revision = "a5b2c3d4e6f7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "buddy_line_packs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("task_id", sa.Integer(), sa.ForeignKey("tasks.id"), nullable=False, unique=True),
        sa.Column("language", sa.String(length=2), nullable=False),
        sa.Column("prompt_version", sa.String(length=40), nullable=False),
        sa.Column("lines", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("buddy_line_packs")
