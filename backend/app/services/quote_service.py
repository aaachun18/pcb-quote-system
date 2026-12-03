"""報價單的建立、查詢、審核（呼叫 pricing + DB）。"""

from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.enums import QuoteStatus
from app.errors import InvalidStatusTransitionError, QuoteNotFoundError
from app.models import Quote
from app.schemas import QuoteInput as QuoteInputSchema
from app.services import pricing
from app.timeutil import now_taipei

# 合法的審核狀態轉換
ALLOWED_TRANSITIONS: dict[QuoteStatus, frozenset[QuoteStatus]] = {
    QuoteStatus.PENDING: frozenset({QuoteStatus.APPROVED, QuoteStatus.REJECTED}),
}


def to_pricing_input(data: QuoteInputSchema) -> pricing.QuoteInput:
    return pricing.QuoteInput(
        customer_tier=data.customer_tier,
        product_type=data.product_type,
        quantity=data.quantity,
        is_rush=data.is_rush,
        delivery_region=data.delivery_region,
    )


def preview_quote(data: QuoteInputSchema) -> pricing.QuoteCalculation:
    """只計算不存檔。"""
    return pricing.calculate_quote(to_pricing_input(data))


def build_quote_no(created_at: datetime, quote_id: int) -> str:
    """報價單號：Q-YYYYMMDD-{id:04d}，流水號為全域 id（假設 A8）。"""
    return f"Q-{created_at:%Y%m%d}-{quote_id:04d}"


def create_quote(db: Session, data: QuoteInputSchema) -> Quote:
    """後端重新計算後存入（不接受前端傳入的計算結果）。

    單號產生：同一交易內 INSERT → flush 取得自增 id → 組出單號 → commit。
    不使用 COUNT(*)+1 或查當日最大號碼，避免並發時唯一鍵衝突。
    """
    calc = preview_quote(data)

    quote = Quote(
        customer_tier=data.customer_tier,
        product_type=data.product_type,
        quantity=data.quantity,
        is_rush=data.is_rush,
        delivery_region=data.delivery_region,
        base_unit_price=calc.base_unit_price,
        discount_rate=calc.discount_rate,
        unit_price=calc.unit_price,
        subtotal=calc.subtotal,
        rush_surcharge=calc.rush_surcharge,
        total_amount=calc.total_amount,
        lead_time_days=calc.lead_time_days,
        status=QuoteStatus.PENDING,
        created_at=now_taipei(),
    )
    try:
        db.add(quote)
        db.flush()
        quote.quote_no = build_quote_no(quote.created_at, quote.id)
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(quote)
    return quote


def get_quote(db: Session, quote_id: int, *, for_update: bool = False) -> Quote:
    stmt = select(Quote).where(Quote.id == quote_id)
    if for_update:
        stmt = stmt.with_for_update()
    quote = db.scalars(stmt).one_or_none()
    if quote is None:
        raise QuoteNotFoundError(quote_id)
    return quote


def list_quotes(
    db: Session, *, status: QuoteStatus | None, page: int, page_size: int
) -> tuple[list[Quote], int]:
    base = select(Quote)
    if status is not None:
        base = base.where(Quote.status == status)

    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    items = db.scalars(
        base.order_by(Quote.created_at.desc(), Quote.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return list(items), total


def update_status(
    db: Session, quote_id: int, target: QuoteStatus, review_note: str | None
) -> Quote:
    """審核：只允許 PENDING → APPROVED / REJECTED（假設 A13）。"""
    try:
        quote = get_quote(db, quote_id, for_update=True)
        if target not in ALLOWED_TRANSITIONS.get(quote.status, frozenset()):
            raise InvalidStatusTransitionError(quote.status, target)

        quote.status = target
        quote.review_note = review_note.strip() if review_note and review_note.strip() else None
        quote.reviewed_at = now_taipei()
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(quote)
    return quote
