"""報價單 API。"""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.enums import (
    CUSTOMER_TIER_LABELS,
    DELIVERY_REGION_LABELS,
    PRODUCT_TYPE_LABELS,
    QUOTE_STATUS_LABELS,
    QuoteStatus,
)
from app.errors import RUSH_NOT_ALLOWED_MESSAGE
from app.schemas import (
    CustomerTierOption,
    DeliveryRegionOption,
    ErrorResponse,
    OptionsOut,
    ProductTypeOption,
    QuoteCalculationOut,
    QuoteInput,
    QuoteListOut,
    QuoteOut,
    QuoteStatusOption,
    StatusUpdateIn,
)
from app.services import quote_service
from app.services.pricing import RUSH_NOT_ALLOWED_PRODUCTS

router = APIRouter(prefix="/api")

DbSession = Annotated[Session, Depends(get_db)]

BUSINESS_ERROR = {400: {"model": ErrorResponse, "description": "業務規則錯誤"}}
NOT_FOUND = {404: {"model": ErrorResponse, "description": "找不到報價單"}}


@router.get("/options", response_model=OptionsOut, tags=["options"], summary="所有選項代碼與中文標籤")
def get_options() -> OptionsOut:
    return OptionsOut(
        customer_tiers=[CustomerTierOption(value=k, label=v) for k, v in CUSTOMER_TIER_LABELS.items()],
        product_types=[
            ProductTypeOption(value=k, label=v, rush_allowed=k not in RUSH_NOT_ALLOWED_PRODUCTS)
            for k, v in PRODUCT_TYPE_LABELS.items()
        ],
        delivery_regions=[DeliveryRegionOption(value=k, label=v) for k, v in DELIVERY_REGION_LABELS.items()],
        statuses=[QuoteStatusOption(value=k, label=v) for k, v in QUOTE_STATUS_LABELS.items()],
        rush_not_allowed_message=RUSH_NOT_ALLOWED_MESSAGE,
    )


@router.post(
    "/quotes/preview",
    response_model=QuoteCalculationOut,
    responses=BUSINESS_ERROR,
    tags=["quotes"],
    summary="即時試算（只計算不存檔）",
)
def preview_quote(data: QuoteInput) -> QuoteCalculationOut:
    return QuoteCalculationOut.model_validate(quote_service.preview_quote(data))


@router.post(
    "/quotes",
    response_model=QuoteOut,
    status_code=status.HTTP_201_CREATED,
    responses=BUSINESS_ERROR,
    tags=["quotes"],
    summary="建立報價單（後端重新計算後存入）",
)
def create_quote(data: QuoteInput, db: DbSession) -> QuoteOut:
    return QuoteOut.model_validate(quote_service.create_quote(db, data))


@router.get("/quotes", response_model=QuoteListOut, tags=["quotes"], summary="報價單列表")
def list_quotes(
    db: DbSession,
    status: Annotated[QuoteStatus | None, Query(description="審核狀態篩選，不帶則為全部")] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
) -> QuoteListOut:
    items, total = quote_service.list_quotes(db, status=status, page=page, page_size=page_size)
    return QuoteListOut(
        items=[QuoteOut.model_validate(q) for q in items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/quotes/{quote_id}",
    response_model=QuoteOut,
    responses=NOT_FOUND,
    tags=["quotes"],
    summary="單筆查詢",
)
def get_quote(quote_id: int, db: DbSession) -> QuoteOut:
    return QuoteOut.model_validate(quote_service.get_quote(db, quote_id))


@router.patch(
    "/quotes/{quote_id}/status",
    response_model=QuoteOut,
    responses={**BUSINESS_ERROR, **NOT_FOUND},
    tags=["quotes"],
    summary="審核（核准 / 退回）",
)
def update_quote_status(quote_id: int, body: StatusUpdateIn, db: DbSession) -> QuoteOut:
    return QuoteOut.model_validate(
        quote_service.update_status(db, quote_id, body.status, body.review_note)
    )
