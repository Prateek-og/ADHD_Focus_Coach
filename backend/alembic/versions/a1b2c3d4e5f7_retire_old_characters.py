"""Phase 5a: the four Rive buddies replace the Phase 3 companions

A child whose saved character is Ducky, Robo, Snek, Sobo (or anything else that
is no longer a character) gets Buddy. Accessories stay: every new character can
wear all four, and the neck-item rule was already checked when they were saved.

Revision ID: a1b2c3d4e5f7
Revises: e9f6a7b8c0d1
Create Date: 2026-12-13 15:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "a1b2c3d4e5f7"
down_revision = "e9f6a7b8c0d1"
branch_labels = None
depends_on = None

# Written out here, not imported from the app, so this migration never changes.
CHARACTERS = ("buddy", "momo", "tara", "golu")


def retire_old_characters(bind) -> int:
    """Sets every saved character that isn't one of the four to buddy; returns how many."""
    children = sa.table("children", sa.column("avatar_character", sa.String))
    result = bind.execute(
        children.update()
        .where(children.c.avatar_character.is_not(None))
        .where(children.c.avatar_character.not_in(CHARACTERS))
        .values(avatar_character="buddy")
    )
    return result.rowcount


def upgrade() -> None:
    retire_old_characters(op.get_bind())


def downgrade() -> None:
    # Which old companion each child had is not kept; Buddy stays.
    pass
