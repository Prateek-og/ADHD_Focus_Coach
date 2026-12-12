"""Phase 4 B6: the caregiver's weekly notes (caregiver_insights)

Revision ID: e9f6a7b8c0d1
Revises: d8e5f6a7b9c0
Create Date: 2026-12-13 00:00:05.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "e9f6a7b8c0d1"
down_revision = "d8e5f6a7b9c0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "caregiver_insights",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("child_id", sa.Integer(), sa.ForeignKey("children.id"), nullable=False),
        sa.Column("week_start", sa.Date(), nullable=False),
        sa.Column("language", sa.String(length=2), nullable=False),
        sa.Column("data_hash", sa.String(length=64), nullable=False),
        sa.Column("notes", sa.JSON(), nullable=False),
        sa.Column("source", sa.String(length=10), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("child_id", "week_start", "language", name="uq_caregiver_insight_week"),
    )
    op.create_index("ix_caregiver_insights_child_id", "caregiver_insights", ["child_id"])


def downgrade() -> None:
    op.drop_index("ix_caregiver_insights_child_id", table_name="caregiver_insights")
    op.drop_table("caregiver_insights")
