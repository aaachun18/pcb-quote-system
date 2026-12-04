"""計算核心單元測試：AGENT.md 第 9 節第 1～11 組，以及規則邊界。"""

from decimal import Decimal

import pytest

from app.enums import CustomerTier, DeliveryRegion, ProductType
from app.errors import RUSH_NOT_ALLOWED_MESSAGE, RushNotAllowedError
from app.services.pricing import (
    QuoteInput,
    calculate_lead_time_days,
    calculate_quote,
    get_discount_rate,
)

HEM = ProductType.HIGH_END_MULTILAYER
DS = ProductType.DOUBLE_SIDED
RF = ProductType.RIGID_FLEX
TW = DeliveryRegion.TAIWAN
AIR = DeliveryRegion.OVERSEAS_AIR


def make_input(
    product_type: ProductType,
    quantity: int,
    is_rush: bool,
    delivery_region: DeliveryRegion,
    customer_tier: CustomerTier = CustomerTier.REGULAR,
) -> QuoteInput:
    return QuoteInput(
        customer_tier=customer_tier,
        product_type=product_type,
        quantity=quantity,
        is_rush=is_rush,
        delivery_region=delivery_region,
    )


# ---------------------------------------------------------------------------
# 驗收案例 1～10
# ---------------------------------------------------------------------------

ACCEPTANCE_CASES = [
    # (#, 產品, 數量, 急件, 地區, 預期總金額, 預期交期)
    (1, DS, 600, True, TW, 132_480, 5),
    (2, HEM, 1200, False, AIR, 510_000, 11),
    (3, DS, 501, False, TW, 92_184, 7),
    (4, DS, 499, False, TW, 99_800, 6),
    (5, DS, 500, False, TW, 92_000, 6),
    (6, DS, 999, False, TW, 183_816, 7),
    (7, DS, 1000, False, TW, 170_000, 7),
    (8, DS, 1001, False, TW, 170_170, 8),
    (9, RF, 1000, False, AIR, 722_500, 10),
    (10, HEM, 1, True, TW, 600, 4),
]


@pytest.mark.parametrize(
    "case_no, product_type, quantity, is_rush, region, expected_total, expected_days",
    ACCEPTANCE_CASES,
    ids=[f"case-{c[0]}" for c in ACCEPTANCE_CASES],
)
def test_acceptance_cases(case_no, product_type, quantity, is_rush, region, expected_total, expected_days):
    result = calculate_quote(make_input(product_type, quantity, is_rush, region))

    assert result.total_amount == Decimal(expected_total)
    assert result.lead_time_days == expected_days


# ---------------------------------------------------------------------------
# RTM 補充案例（非 §9 驗收案例，見 docs/測試案例設計規格書.md）
# ---------------------------------------------------------------------------

RTM_CASES = [
    # (TC ID, 產品, 數量, 急件, 地區, 預期總金額, 預期交期)
    ("TC-11", HEM, 100, False, TW, 50_000, 6),
    ("TC-12", DS, 100, False, TW, 20_000, 6),
    ("TC-13", RF, 100, False, TW, 85_000, 6),
    ("TC-20", HEM, 600, False, TW, 276_000, 7),
    ("TC-24", HEM, 100, True, TW, 60_000, 4),
    ("TC-27", DS, 1, False, TW, 200, 6),
    ("TC-30", DS, 100, False, AIR, 20_000, 9),
    ("TC-31", HEM, 1200, True, AIR, 612_000, 9),
]


@pytest.mark.parametrize(
    "tc_id, product_type, quantity, is_rush, region, expected_total, expected_days",
    RTM_CASES,
    ids=[c[0] for c in RTM_CASES],
)
def test_rtm_cases(tc_id, product_type, quantity, is_rush, region, expected_total, expected_days):
    result = calculate_quote(make_input(product_type, quantity, is_rush, region))

    assert result.total_amount == Decimal(expected_total)
    assert result.lead_time_days == expected_days


# ---------------------------------------------------------------------------
# 驗收案例 11：軟硬結合板 + 急件 → 拒絕
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("quantity", [1, 499, 500, 1000, 5000])
@pytest.mark.parametrize("region", [TW, AIR])
@pytest.mark.parametrize("tier", list(CustomerTier))
def test_case_11_rigid_flex_rush_not_allowed(quantity, region, tier):
    with pytest.raises(RushNotAllowedError) as exc_info:
        calculate_quote(make_input(RF, quantity, True, region, tier))

    assert exc_info.value.code == "RUSH_NOT_ALLOWED"
    assert exc_info.value.message == RUSH_NOT_ALLOWED_MESSAGE
    assert exc_info.value.status_code == 400


# ---------------------------------------------------------------------------
# 計算明細
# ---------------------------------------------------------------------------


def test_breakdown_case_1():
    result = calculate_quote(make_input(DS, 600, True, TW))

    assert result.base_unit_price == Decimal("200.00")
    assert result.discount_rate == Decimal("0.92")
    assert result.unit_price == Decimal("184.00")
    assert result.subtotal == Decimal("110400.00")
    assert result.rush_surcharge == Decimal("22080.00")
    assert result.total_amount == Decimal("132480")


def test_non_rush_has_zero_surcharge():
    result = calculate_quote(make_input(HEM, 1200, False, AIR))
    assert result.rush_surcharge == Decimal("0.00")
    assert result.subtotal == Decimal("510000.00")


def test_all_amounts_are_decimal():
    result = calculate_quote(make_input(DS, 777, True, AIR))
    for field in ("base_unit_price", "discount_rate", "unit_price", "subtotal", "rush_surcharge", "total_amount"):
        assert isinstance(getattr(result, field), Decimal), field
    assert isinstance(result.lead_time_days, int)


def test_total_amount_rounds_half_up_to_integer():
    """假設 A2：軟硬結合板 85 折單價 722.5，1001 片小計 723,222.50 → 四捨五入為 723,223。

    （銀行家捨入會得到 723,222，此測試確保使用 ROUND_HALF_UP。）
    """
    result = calculate_quote(make_input(RF, 1001, False, TW))

    assert result.unit_price == Decimal("722.50")
    assert result.subtotal == Decimal("723222.50")
    assert result.total_amount == Decimal("723223")
    assert result.total_amount.as_tuple().exponent == 0


def test_customer_tier_does_not_affect_price():
    results = {tier: calculate_quote(make_input(HEM, 800, True, AIR, tier)) for tier in CustomerTier}
    assert len({r.total_amount for r in results.values()}) == 1
    assert len({r.lead_time_days for r in results.values()}) == 1


def test_overseas_air_does_not_affect_price():
    taiwan = calculate_quote(make_input(HEM, 800, False, TW))
    overseas = calculate_quote(make_input(HEM, 800, False, AIR))
    assert taiwan.total_amount == overseas.total_amount
    assert overseas.lead_time_days == taiwan.lead_time_days + 3


# ---------------------------------------------------------------------------
# 折扣邊界
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "quantity, expected_rate",
    [
        (1, Decimal("1.00")),
        (499, Decimal("1.00")),
        (500, Decimal("0.92")),
        (999, Decimal("0.92")),
        (1000, Decimal("0.85")),
        (1001, Decimal("0.85")),
        (100_000, Decimal("0.85")),
    ],
)
def test_discount_rate_boundaries(quantity, expected_rate):
    assert get_discount_rate(quantity) == expected_rate


# ---------------------------------------------------------------------------
# 交期邊界
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "quantity, is_rush, region, expected_days",
    [
        (1, False, TW, 6),  # 不足 500 片以 1 天計
        (500, False, TW, 6),
        (501, False, TW, 7),  # 需求規格範例
        (1000, False, TW, 7),
        (1001, False, TW, 8),
        (1, True, TW, 4),  # 急件減 2 天
        (1, True, AIR, 7),  # 先套急件，再加海外 3 天
        (1, False, AIR, 9),
        (2500, True, AIR, 11),  # 5+5-2+3
    ],
)
def test_lead_time_days(quantity, is_rush, region, expected_days):
    assert calculate_lead_time_days(quantity, is_rush, region) == expected_days


def test_rush_minimum_lead_time_is_kept(monkeypatch):
    """假設 A4：現行規則下最低 3 天不會觸發；調低基礎天數時應生效。"""
    import app.services.pricing as pricing

    monkeypatch.setattr(pricing, "BASE_LEAD_TIME_DAYS", 0)
    # 0 + 1 - 2 = -1 → 最低 3 天
    assert pricing.calculate_lead_time_days(1, True, TW) == 3
    # 海外空運在最低天數之後才加
    assert pricing.calculate_lead_time_days(1, True, AIR) == 6


# ---------------------------------------------------------------------------
# 防禦性檢查
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("quantity", [0, -1, True])
def test_invalid_quantity_raises_value_error(quantity):
    with pytest.raises(ValueError):
        calculate_quote(make_input(DS, quantity, False, TW))


def test_rigid_flex_non_rush_is_allowed():
    result = calculate_quote(make_input(RF, 1, False, TW))
    assert result.total_amount == Decimal("850")
