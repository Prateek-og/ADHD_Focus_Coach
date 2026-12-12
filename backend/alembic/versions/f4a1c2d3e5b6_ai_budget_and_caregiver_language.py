"""Phase 4 B1: per-child AI budget table and the caregiver's own language

ai_usage_child_daily counts AI uses per child, India day and kind, with the
tokens Gemini reported. users.language is the caregiver's app language
(children keep theirs in children.language).

Revision ID: f4a1c2d3e5b6
Revises: e0a1b2c3d4f5
Create Date: 2026-12-13 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "f4a1c2d3e5b6"
down_revision = "e0a1b2c3d4f5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("language", sa.String(length=2), nullable=False, server_default=sa.text("'en'")),
    )
    op.create_table(
        "ai_usage_child_daily",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("child_id", sa.Integer(), sa.ForeignKey("children.id"), nullable=False),
        sa.Column("usage_date", sa.Date(), nullable=False),
        sa.Column("kind", sa.String(length=20), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.Column("input_tokens", sa.Integer(), nullable=False),
        sa.Column("output_tokens", sa.Integer(), nullable=False),
        sa.UniqueConstraint("child_id", "usage_date", "kind",
                            name="uq_ai_usage_child_daily_child_date_kind"),
    )


def downgrade() -> None:
    op.drop_table("ai_usage_child_daily")
    op.drop_column("users", "language")
