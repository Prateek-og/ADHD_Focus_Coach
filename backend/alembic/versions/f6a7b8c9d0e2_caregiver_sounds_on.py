"""Caregiver's sounds in the grown-up area: users.tap_sound (off) becomes users.sound_on (on by default)

The off-by-default tap sound (e5f6a7b8c9d1) was never deployed, so every caregiver starts with sounds on.

Revision ID: f6a7b8c9d0e2
Revises: e5f6a7b8c9d1
Create Date: 2026-12-13 23:30:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "f6a7b8c9d0e2"
down_revision = "e5f6a7b8c9d1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("users", "tap_sound", new_column_name="sound_on", server_default=sa.text("true"))
    op.execute("UPDATE users SET sound_on = true")


def downgrade() -> None:
    op.alter_column("users", "sound_on", new_column_name="tap_sound", server_default=sa.text("false"))
    op.execute("UPDATE users SET tap_sound = false")
