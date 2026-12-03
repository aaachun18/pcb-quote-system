"""建立 quotes 資料表

Revision ID: 0001
Revises:
Create Date: 2026-12-04
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "quotes",
        sa.Column("id", sa.BigInteger().with_variant(sa.Integer(), "sqlite"), primary_key=True, autoincrement=True),
        sa.Column("quote_no", sa.String(20), nullable=True, comment="報價單號 Q-YYYYMMDD-{id:04d}"),
        sa.Column("customer_tier", sa.String(20), nullable=False, comment="客戶等級代碼"),
        sa.Column("product_type", sa.String(30), nullable=False, comment="產品類型代碼"),
        sa.Column("quantity", sa.Integer(), nullable=False, comment="數量（片）"),
        sa.Column("is_rush", sa.Boolean(), nullable=False, comment="是否急件"),
        sa.Column("delivery_region", sa.String(20), nullable=False, comment="交貨地區代碼"),
        sa.Column("base_unit_price", sa.Numeric(12, 2), nullable=False, comment="基礎單價快照"),
        sa.Column("discount_rate", sa.Numeric(4, 2), nullable=False, comment="折扣率快照"),
        sa.Column("unit_price", sa.Numeric(12, 2), nullable=False, comment="折扣後單價"),
        sa.Column("subtotal", sa.Numeric(14, 2), nullable=False, comment="小計"),
        sa.Column("rush_surcharge", sa.Numeric(14, 2), nullable=False, comment="急件加價"),
        sa.Column("total_amount", sa.Numeric(14, 0), nullable=False, comment="總金額（四捨五入至整數元）"),
        sa.Column("lead_time_days", sa.Integer(), nullable=False, comment="預計交期天數"),
        sa.Column("status", sa.String(20), nullable=False, server_default="PENDING", comment="審核狀態"),
        sa.Column("review_note", sa.String(255), nullable=True, comment="審核備註"),
        sa.Column("reviewed_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("quantity >= 1", name="ck_quotes_quantity_positive"),
        sa.UniqueConstraint("quote_no", name="uq_quotes_quote_no"),
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_unicode_ci",
    )
    op.create_index("ix_quotes_status", "quotes", ["status"])
    op.create_index("ix_quotes_created_at", "quotes", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_quotes_created_at", table_name="quotes")
    op.drop_index("ix_quotes_status", table_name="quotes")
    op.drop_table("quotes")
