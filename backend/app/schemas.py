"""Pydantic request / response。"""

from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer, StrictBool, StrictInt

from app.enums import CustomerTier, DeliveryRegion, ProductType, QuoteStatus

# 金額在 JSON 中以數字輸出，方便前端顯示；計算全程仍為 Decimal。
Money = Annotated[Decimal, PlainSerializer(float, return_type=float, when_used="json")]
WholeAmount = Annotated[Decimal, PlainSerializer(int, return_type=int, when_used="json")]


# ---------------------------------------------------------------------------
# 錯誤
# ---------------------------------------------------------------------------


class ErrorDetail(BaseModel):
    code: str = Field(examples=["RUSH_NOT_ALLOWED"])
    message: str = Field(examples=["軟硬結合板因製程固定，不接受急件。"])


class ErrorResponse(BaseModel):
    detail: ErrorDetail


# ---------------------------------------------------------------------------
# 報價
# ---------------------------------------------------------------------------


class QuoteInput(BaseModel):
    """報價輸入。多傳的欄位（例如前端算好的 total_amount）一律忽略，由後端重新計算。"""

    model_config = ConfigDict(extra="ignore")

    customer_tier: CustomerTier = Field(description="客戶等級")
    product_type: ProductType = Field(description="產品類型")
    # 嚴格整數：0、負數、小數、字串、布林皆回傳 422（假設 A11）
    quantity: StrictInt = Field(ge=1, description="數量（片），正整數")
    is_rush: StrictBool = Field(description="是否急件")
    delivery_region: DeliveryRegion = Field(description="交貨地區")


class QuoteCalculationOut(BaseModel):
    """計算明細（preview 與 create 共用）。"""

    model_config = ConfigDict(from_attributes=True)

    base_unit_price: Money = Field(description="基礎單價（元/片）")
    discount_rate: Money = Field(description="折扣率，例如 0.92")
    unit_price: Money = Field(description="折扣後單價")
    subtotal: Money = Field(description="小計")
    rush_surcharge: Money = Field(description="急件加價")
    total_amount: WholeAmount = Field(description="總金額（四捨五入至整數元）")
    lead_time_days: int = Field(description="預計交期天數")


class QuoteOut(QuoteCalculationOut):
    id: int
    quote_no: str
    customer_tier: CustomerTier
    product_type: ProductType
    quantity: int
    is_rush: bool
    delivery_region: DeliveryRegion
    status: QuoteStatus
    review_note: str | None
    reviewed_at: datetime | None
    created_at: datetime
    updated_at: datetime


class QuoteListOut(BaseModel):
    items: list[QuoteOut]
    total: int
    page: int
    page_size: int


class StatusUpdateIn(BaseModel):
    status: QuoteStatus = Field(description="APPROVED 或 REJECTED")
    review_note: str | None = Field(default=None, max_length=255, description="審核備註")


# ---------------------------------------------------------------------------
# 選項
# ---------------------------------------------------------------------------


class CustomerTierOption(BaseModel):
    value: CustomerTier
    label: str


class ProductTypeOption(BaseModel):
    value: ProductType
    label: str
    rush_allowed: bool


class DeliveryRegionOption(BaseModel):
    value: DeliveryRegion
    label: str


class QuoteStatusOption(BaseModel):
    value: QuoteStatus
    label: str


class OptionsOut(BaseModel):
    customer_tiers: list[CustomerTierOption]
    product_types: list[ProductTypeOption]
    delivery_regions: list[DeliveryRegionOption]
    statuses: list[QuoteStatusOption]
    rush_not_allowed_message: str
