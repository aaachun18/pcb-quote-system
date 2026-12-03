"""SQLAlchemy ORM。"""

from datetime import datetime
from decimal import Decimal
from enum import Enum as PyEnum

from sqlalchemy import BigInteger, Boolean, CheckConstraint, DateTime, Enum, Integer, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.enums import CustomerTier, DeliveryRegion, ProductType, QuoteStatus
from app.timeutil import now_taipei


def _enum_column(enum_cls: type[PyEnum], length: int) -> Enum:
    """以 VARCHAR 存 Enum 代碼（不使用 MySQL 原生 ENUM，方便日後新增選項）。"""
    return Enum(
        enum_cls,
        native_enum=False,
        create_constraint=False,
        length=length,
        values_callable=lambda e: [m.value for m in e],
        validate_strings=True,
    )


class Quote(Base):
    __tablename__ = "quotes"
    __table_args__ = (
        CheckConstraint("quantity >= 1", name="ck_quotes_quantity_positive"),
        {"mysql_charset": "utf8mb4", "mysql_collate": "utf8mb4_unicode_ci"},
    )

    # SQLite 只有 INTEGER PRIMARY KEY 會自動遞增，測試時用 Integer
    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True
    )
    # 兩步驟寫入：先 INSERT 取得 id，再組出單號（見 quote_service.create_quote）
    quote_no: Mapped[str | None] = mapped_column(String(20), unique=True, nullable=True)

    # 輸入
    customer_tier: Mapped[CustomerTier] = mapped_column(_enum_column(CustomerTier, 20))
    product_type: Mapped[ProductType] = mapped_column(_enum_column(ProductType, 30))
    quantity: Mapped[int] = mapped_column(Integer)
    is_rush: Mapped[bool] = mapped_column(Boolean)
    delivery_region: Mapped[DeliveryRegion] = mapped_column(_enum_column(DeliveryRegion, 20))

    # 計算結果快照
    base_unit_price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    discount_rate: Mapped[Decimal] = mapped_column(Numeric(4, 2))
    unit_price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    subtotal: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    rush_surcharge: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    total_amount: Mapped[Decimal] = mapped_column(Numeric(14, 0))
    lead_time_days: Mapped[int] = mapped_column(Integer)

    # 審核
    status: Mapped[QuoteStatus] = mapped_column(
        _enum_column(QuoteStatus, 20), default=QuoteStatus.PENDING, index=True
    )
    review_note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=now_taipei, server_default=func.now(), index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=now_taipei, onupdate=now_taipei, server_default=func.now()
    )
