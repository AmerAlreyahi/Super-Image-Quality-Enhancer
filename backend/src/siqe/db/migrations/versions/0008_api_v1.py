"""API v1 foundation: key scopes, job priority/client_ref/key_id, v1_inputs and v1_idempotency.

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-06
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "api_keys",
        sa.Column(
            "scopes",
            postgresql.ARRAY(sa.Text()),
            server_default=sa.text("ARRAY['run','embed','admin']::text[]"),
            nullable=False,
        ),
    )

    op.add_column(
        "jobs",
        sa.Column("priority", sa.String(16), server_default="interactive", nullable=False),
    )
    op.add_column("jobs", sa.Column("client_ref", sa.String(255), nullable=True))
    op.add_column(
        "jobs",
        sa.Column(
            "key_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("api_keys.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("ix_jobs_priority", "jobs", ["priority"])
    op.create_index("ix_jobs_client_ref", "jobs", ["client_ref"])
    op.create_index("ix_jobs_key_id", "jobs", ["key_id"])

    op.create_table(
        "v1_inputs",
        sa.Column("sha256", sa.String(64), primary_key=True),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("format", sa.String(16), nullable=False),
        sa.Column("bit_depth", sa.Integer(), server_default="8", nullable=False),
        sa.Column("has_alpha", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("extension", sa.String(16), nullable=False),
        sa.Column("storage_path", sa.Text(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_v1_inputs_expires_at", "v1_inputs", ["expires_at"])

    op.create_table(
        "v1_idempotency",
        sa.Column("key", sa.String(128), primary_key=True),
        sa.Column(
            "key_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("api_keys.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("request_hash", sa.String(64), nullable=False),
        sa.Column(
            "job_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("jobs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_v1_idempotency_expires_at", "v1_idempotency", ["expires_at"])


def downgrade() -> None:
    op.drop_index("ix_v1_idempotency_expires_at", table_name="v1_idempotency")
    op.drop_table("v1_idempotency")
    op.drop_index("ix_v1_inputs_expires_at", table_name="v1_inputs")
    op.drop_table("v1_inputs")
    op.drop_index("ix_jobs_key_id", table_name="jobs")
    op.drop_index("ix_jobs_client_ref", table_name="jobs")
    op.drop_index("ix_jobs_priority", table_name="jobs")
    op.drop_column("jobs", "key_id")
    op.drop_column("jobs", "client_ref")
    op.drop_column("jobs", "priority")
    op.drop_column("api_keys", "scopes")
