"""範例資料：資料表為空時，塞入幾筆不同狀態的報價單，方便直接看到列表與篩選效果。

透過 quote_service 建立，金額由計算核心產生，確保與規則一致。
執行：python -m app.seed（僅在 SEED_SAMPLE_DATA=true 時寫入）
"""

from sqlalchemy import func, select

from app.config import settings
from app.db import SessionLocal
from app.enums import CustomerTier, DeliveryRegion, ProductType, QuoteStatus
from app.models import Quote
from app.schemas import QuoteInput
from app.services import quote_service

SAMPLES: list[tuple[QuoteInput, QuoteStatus, str | None]] = [
    (
        QuoteInput(customer_tier=CustomerTier.VIP, product_type=ProductType.HIGH_END_MULTILAYER,
                   quantity=1200, is_rush=False, delivery_region=DeliveryRegion.OVERSEAS_AIR),
        QuoteStatus.APPROVED, "VIP 客戶長期訂單，核准。",
    ),
    (
        QuoteInput(customer_tier=CustomerTier.REGULAR, product_type=ProductType.DOUBLE_SIDED,
                   quantity=600, is_rush=True, delivery_region=DeliveryRegion.TAIWAN),
        QuoteStatus.APPROVED, None,
    ),
    (
        QuoteInput(customer_tier=CustomerTier.NEW, product_type=ProductType.RIGID_FLEX,
                   quantity=1000, is_rush=False, delivery_region=DeliveryRegion.OVERSEAS_AIR),
        QuoteStatus.REJECTED, "新客戶需先完成信用審查。",
    ),
    (
        QuoteInput(customer_tier=CustomerTier.REGULAR, product_type=ProductType.DOUBLE_SIDED,
                   quantity=501, is_rush=False, delivery_region=DeliveryRegion.TAIWAN),
        QuoteStatus.PENDING, None,
    ),
    (
        QuoteInput(customer_tier=CustomerTier.VIP, product_type=ProductType.HIGH_END_MULTILAYER,
                   quantity=1, is_rush=True, delivery_region=DeliveryRegion.TAIWAN),
        QuoteStatus.PENDING, None,
    ),
    (
        QuoteInput(customer_tier=CustomerTier.NEW, product_type=ProductType.DOUBLE_SIDED,
                   quantity=999, is_rush=False, delivery_region=DeliveryRegion.OVERSEAS_AIR),
        QuoteStatus.PENDING, None,
    ),
]


def seed() -> int:
    with SessionLocal() as db:
        if db.scalar(select(func.count()).select_from(Quote)):
            return 0
        for data, status, note in SAMPLES:
            quote = quote_service.create_quote(db, data)
            if status != QuoteStatus.PENDING:
                quote_service.update_status(db, quote.id, status, note)
        return len(SAMPLES)


if __name__ == "__main__":
    if settings.seed_sample_data:
        count = seed()
        print(f"[seed] 已建立 {count} 筆範例報價單。" if count else "[seed] 已有資料，略過。")
    else:
        print("[seed] SEED_SAMPLE_DATA 未啟用，略過。")
