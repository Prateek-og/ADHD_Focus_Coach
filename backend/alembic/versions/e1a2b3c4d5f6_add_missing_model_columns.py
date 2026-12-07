"""add columns the models use but the migration chain never created

The shared Supabase database already has these columns (added outside
Alembic), so a fresh database built from the chain was missing them and
task creation / feedback / telemetry inserts failed with
"column does not exist". Every add is guarded, so this is a no-op on a
database that already has the column.

Intentionally NOT done here: dropping the legacy ``feedback.task_step_id``
column (removed from the model). Dropping it would destroy data on the
shared database; decide that separately.

Revision ID: e1a2b3c4d5f6
Revises: c4f5a6b7d8e9
Create Date: 2026-12-08 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e1a2b3c4d5f6'
down_revision: Union[str, Sequence[str], None] = 'c4f5a6b7d8e9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


FEEDBACK_OPTION_COLUMNS = (
    'task_difficulty',
    'hardest_part',
    'instruction_clarity',
    'focus_level',
    'when_stuck',
    'next_time',
)


def _columns(table: str) -> set[str]:
    inspector = sa.inspect(op.get_bind())
    return {column['name'] for column in inspector.get_columns(table)}


def upgrade() -> None:
    feedback_columns = _columns('feedback')
    for name in FEEDBACK_OPTION_COLUMNS:
        if name not in feedback_columns:
            op.add_column('feedback', sa.Column(name, sa.String(length=40), nullable=True))

    task_columns = _columns('tasks')
    for name in ('refinement_count', 'decomposition_count'):
        if name not in task_columns:
            op.add_column(
                'tasks',
                sa.Column(name, sa.Integer(), server_default=sa.text('0'), nullable=False),
            )
    if 'break_started_at' not in task_columns:
        op.add_column(
            'tasks',
            sa.Column('break_started_at', sa.DateTime(timezone=True), nullable=True),
        )

    if 'occurred_at' not in _columns('telemetry_events'):
        op.add_column(
            'telemetry_events',
            sa.Column('occurred_at', sa.DateTime(timezone=True), nullable=True),
        )


def downgrade() -> None:
    # Not reversible safely: on Supabase these columns predate this migration
    # and hold real data. Downgrading past this revision leaves them in place.
    pass
