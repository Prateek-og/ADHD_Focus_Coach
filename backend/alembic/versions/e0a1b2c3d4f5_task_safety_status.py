"""tasks.safety_status: result of the safety check on the task's text

Existing tasks become "unchecked" and stay visible; only new or edited tasks
are checked again automatically.

Revision ID: e0a1b2c3d4f5
Revises: d9f0a1b2c3e4
Create Date: 2026-12-10 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "e0a1b2c3d4f5"
down_revision = "d9f0a1b2c3e4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "tasks",
        sa.Column("safety_status", sa.String(length=16), nullable=False, server_default=sa.text("'unchecked'")),
    )


def downgrade() -> None:
    op.drop_column("tasks", "safety_status")
