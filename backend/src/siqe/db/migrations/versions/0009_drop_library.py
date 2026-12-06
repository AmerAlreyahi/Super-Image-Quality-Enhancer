"""Drop Library/Studio tables, indexes, and Asset columns.

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-06
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_DROPPED_INDEXES = (
    "ix_assets_taken_at",
    "ix_assets_duplicate_group",
    "ix_assets_quarantined_at",
    "ix_assets_tags",
    "ix_assets_auto_tags",
    "ix_assets_embedding",
)

_DROPPED_ASSET_COLUMNS = (
    "edits",
    "edits_updated_at",
    "analysis_version",
    "phash",
    "dhash",
    "sharpness",
    "color",
    "color_hex",
    "taken_at",
    "embedding",
    "embedding_model",
    "tags",
    "auto_tags",
    "duplicate_group",
    "duplicate_rank",
    "duplicate_ok",
    "quarantined_at",
    "quarantine_reason",
    "faces",
)


def upgrade() -> None:
    op.execute("DROP TABLE IF EXISTS album_assets")
    op.execute("DROP TABLE IF EXISTS albums")
    op.execute("DROP TABLE IF EXISTS import_files")
    op.execute("DROP TABLE IF EXISTS renditions")

    for index_name in _DROPPED_INDEXES:
        op.execute(f"DROP INDEX IF EXISTS {index_name}")

    for column_name in _DROPPED_ASSET_COLUMNS:
        op.drop_column("assets", column_name)

    op.execute("DROP TYPE IF EXISTS rendition_status")
    op.execute("DROP TYPE IF EXISTS album_kind")
    op.execute("DROP TYPE IF EXISTS import_state")


def downgrade() -> None:
    raise NotImplementedError("0009 removal of Library and Studio tables is one-way")
