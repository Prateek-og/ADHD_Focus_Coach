"""breaks per task: tasks.breaks_used and children.max_breaks

Revision ID: d9f0a1b2c3e4
Revises: c8e9f0a1b2d3
Create Date: 2026-12-10 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "d9f0a1b2c3e4"
down_revision = "c8e9f0a1b2d3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("children", sa.Column("max_breaks", sa.Integer(), nullable=False, server_default=sa.text("3")))
    op.add_column("tasks", sa.Column("breaks_used", sa.Integer(), nullable=False, server_default=sa.text("0")))
    # Until now a task had at most one break, recorded by its start time.
    op.execute("UPDATE tasks SET breaks_used = 1 WHERE break_started_at IS NOT NULL")


def downgrade() -> None:
    op.drop_column("tasks", "breaks_used")
    op.drop_column("children", "max_breaks")
