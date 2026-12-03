"""報價與交期計算（純函式，不碰資料庫）。

這是整個系統計價規則的唯一來源（single source of truth）。
預覽 API、建立報價單 API 都呼叫這裡；前端不得自行實作任何公式。

金額全程使用 Decimal，禁止使用 float。
"""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from app.enums import CustomerTier, DeliveryRegion, ProductType
from app.errors import RushNotAllowedError

# ---------------------------------------------------------------------------
# 規則常數（對應 Excel 的查找表與魔術數字，集中定義於此）
# ---------------------------------------------------------------------------

# 基礎單價表（對應 Excel VLOOKUP），單位：元/片
BASE_UNIT_PRICES: dict[ProductType, Decimal] = {
    ProductType.HIGH_END_MULTILAYER: Decimal("500"),
    ProductType.DOUBLE_SIDED: Decimal("200"),
    ProductType.RIGID_FLEX: Decimal("850"),
}

# 數量階梯折扣：(最低數量, 折扣率)，由高到低比對。
# 假設 A1：剛好 1000 片歸入 85 折。
DISCOUNT_TIERS: tuple[tuple[int, Decimal], ...] = (
    (1000, Decimal("0.85")),
    (500, Decimal("0.92")),
)
NO_DISCOUNT_RATE = Decimal("1.00")

# 急件：總金額 × 1.2（加收 20%，在折扣之後套用）
RUSH_SURCHARGE_RATE = Decimal("0.20")

# 不接受急件的產品（軟硬結合板因製程固定）
RUSH_NOT_ALLOWED_PRODUCTS: frozenset[ProductType] = frozenset({ProductType.RIGID_FLEX})

# 交期
BASE_LEAD_TIME_DAYS = 5
QUANTITY_PER_EXTRA_DAY = 500
RUSH_DAYS_REDUCTION = 2
MIN_RUSH_LEAD_TIME_DAYS = 3  # 假設 A4：現行規則下不會觸發，仍保留
OVERSEAS_AIR_EXTRA_DAYS = 3

# 進位精度
CENT = Decimal("0.01")
YUAN = Decimal("1")


# ---------------------------------------------------------------------------
# 輸入 / 輸出
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class QuoteInput:
    customer_tier: CustomerTier
    product_type: ProductType
    quantity: int
    is_rush: bool
    delivery_region: DeliveryRegion


@dataclass(frozen=True)
class QuoteCalculation:
    base_unit_price: Decimal  # 基礎單價
    discount_rate: Decimal  # 折扣率
    unit_price: Decimal  # 折扣後單價（兩位小數）
    subtotal: Decimal  # 小計（兩位小數）
    rush_surcharge: Decimal  # 急件加價（兩位小數，非急件為 0）
    total_amount: Decimal  # 總金額（四捨五入至整數元）
    lead_time_days: int  # 預計交期天數


# ---------------------------------------------------------------------------
# 規則函式
# ---------------------------------------------------------------------------


def ensure_rush_allowed(product_type: ProductType, is_rush: bool) -> None:
    """例外規則：軟硬結合板不接受急件。"""
    if is_rush and product_type in RUSH_NOT_ALLOWED_PRODUCTS:
        raise RushNotAllowedError()


def get_base_unit_price(product_type: ProductType) -> Decimal:
    return BASE_UNIT_PRICES[product_type]


def get_discount_rate(quantity: int) -> Decimal:
    for min_quantity, rate in DISCOUNT_TIERS:
        if quantity >= min_quantity:
            return rate
    return NO_DISCOUNT_RATE


def apply_customer_tier_adjustment(amount: Decimal, customer_tier: CustomerTier) -> Decimal:
    """客戶等級調整的擴充點。

    假設 A5：PDF 未定義客戶等級的計價規則，目前原樣回傳。
    不得在未取得業務確認前自行加入折扣。
    """
    return amount


def calculate_lead_time_days(quantity: int, is_rush: bool, delivery_region: DeliveryRegion) -> int:
    """預計交期天數（對應 Excel ROUNDUP）。

    順序：基礎天數 → 急件減天（最低 3 天）→ 海外空運加天。
    """
    _ensure_positive_quantity(quantity)
    extra_days = -(-quantity // QUANTITY_PER_EXTRA_DAY)  # 整數無條件進位，避免浮點誤差
    days = BASE_LEAD_TIME_DAYS + extra_days
    if is_rush:
        days = max(days - RUSH_DAYS_REDUCTION, MIN_RUSH_LEAD_TIME_DAYS)
    if delivery_region == DeliveryRegion.OVERSEAS_AIR:
        days += OVERSEAS_AIR_EXTRA_DAYS
    return days


def calculate_quote(quote_input: QuoteInput) -> QuoteCalculation:
    """計算報價明細與交期。

    Raises:
        RushNotAllowedError: 軟硬結合板 + 急件。
        ValueError: 數量不是正整數（正常情況下 API 層已先擋下）。
    """
    _ensure_positive_quantity(quote_input.quantity)
    ensure_rush_allowed(quote_input.product_type, quote_input.is_rush)

    base_unit_price = get_base_unit_price(quote_input.product_type)
    discount_rate = get_discount_rate(quote_input.quantity)

    unit_price = _to_cent(base_unit_price * discount_rate)
    subtotal = _to_cent(unit_price * quote_input.quantity)
    subtotal = _to_cent(apply_customer_tier_adjustment(subtotal, quote_input.customer_tier))

    rush_surcharge = _to_cent(subtotal * RUSH_SURCHARGE_RATE) if quote_input.is_rush else _to_cent(Decimal("0"))
    total_amount = (subtotal + rush_surcharge).quantize(YUAN, rounding=ROUND_HALF_UP)

    lead_time_days = calculate_lead_time_days(
        quote_input.quantity, quote_input.is_rush, quote_input.delivery_region
    )

    return QuoteCalculation(
        base_unit_price=_to_cent(base_unit_price),
        discount_rate=discount_rate,
        unit_price=unit_price,
        subtotal=subtotal,
        rush_surcharge=rush_surcharge,
        total_amount=total_amount,
        lead_time_days=lead_time_days,
    )


# ---------------------------------------------------------------------------
# 內部工具
# ---------------------------------------------------------------------------


def _to_cent(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _ensure_positive_quantity(quantity: int) -> None:
    # bool 是 int 的子類別，需另外排除
    if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity < 1:
        raise ValueError("數量必須為正整數。")
