"""notification message codes (message_key, message_params)

Revision ID: c8e9f0a1b2d3
Revises: b7d8e9f0a1c2
Create Date: 2026-12-09

Notifications keep a message code and its parameters so the web app can
show them in the reader's language. Existing task reminders get the code
and their task title.
"""
from alembic import op
import sqlalchemy as sa

revision = "c8e9f0a1b2d3"
down_revision = "b7d8e9f0a1c2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("notifications", sa.Column("message_key", sa.String(length=64), nullable=True))
    op.add_column("notifications", sa.Column("message_params", sa.JSON(), nullable=True))
    op.execute(
        """
        UPDATE notifications AS n
        SET message_key = 'notify.msg.TASK_REMINDER',
            message_params = json_build_object('title', t.title)
        FROM tasks AS t
        WHERE n.task_id = t.id AND n.type = 'TASK_REMINDER' AND n.message_key IS NULL
        """
    )


def downgrade() -> None:
    op.drop_column("notifications", "message_params")
    op.drop_column("notifications", "message_key")
