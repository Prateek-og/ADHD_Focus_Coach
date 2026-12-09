"""add language (en | hi) to children

Revision ID: b7d8e9f0a1c2
Revises: a3c4d5e6f7b8
Create Date: 2026-12-09 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b7d8e9f0a1c2'
down_revision: Union[str, Sequence[str], None] = 'a3c4d5e6f7b8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'children',
        sa.Column('language', sa.String(length=2), server_default=sa.text("'en'"), nullable=False),
    )


def downgrade() -> None:
    op.drop_column('children', 'language')
