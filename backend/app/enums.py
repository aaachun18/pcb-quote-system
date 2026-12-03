"""所有選項的 Enum 與中文顯示名稱。

資料庫與 API 一律使用英文代碼；中文顯示名稱必須與作業 PDF 原文一致。
"""

from enum import Enum


class CustomerTier(str, Enum):
    VIP = "VIP"
    REGULAR = "REGULAR"
    NEW = "NEW"


class ProductType(str, Enum):
    HIGH_END_MULTILAYER = "HIGH_END_MULTILAYER"
    DOUBLE_SIDED = "DOUBLE_SIDED"
    RIGID_FLEX = "RIGID_FLEX"


class DeliveryRegion(str, Enum):
    TAIWAN = "TAIWAN"
    OVERSEAS_AIR = "OVERSEAS_AIR"


class QuoteStatus(str, Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


CUSTOMER_TIER_LABELS: dict[CustomerTier, str] = {
    CustomerTier.VIP: "VIP",
    CustomerTier.REGULAR: "一般",
    CustomerTier.NEW: "新客戶",
}

PRODUCT_TYPE_LABELS: dict[ProductType, str] = {
    ProductType.HIGH_END_MULTILAYER: "高階多層板",
    ProductType.DOUBLE_SIDED: "一般雙面板",
    ProductType.RIGID_FLEX: "軟硬結合板",
}

DELIVERY_REGION_LABELS: dict[DeliveryRegion, str] = {
    DeliveryRegion.TAIWAN: "台灣本島",
    DeliveryRegion.OVERSEAS_AIR: "海外空運",
}

QUOTE_STATUS_LABELS: dict[QuoteStatus, str] = {
    QuoteStatus.PENDING: "待審核",
    QuoteStatus.APPROVED: "已核准",
    QuoteStatus.REJECTED: "已退回",
}
