"""業務錯誤類別。

業務規則錯誤統一回應格式：
    { "detail": { "code": "RUSH_NOT_ALLOWED", "message": "..." } }
由 `app.main` 註冊的 exception handler 轉成 HTTP 回應。
"""

from app.enums import QUOTE_STATUS_LABELS, QuoteStatus

RUSH_NOT_ALLOWED_MESSAGE = "軟硬結合板因製程固定，不接受急件。"


class BusinessError(Exception):
    """所有業務規則錯誤的基底類別。"""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


class RushNotAllowedError(BusinessError):
    def __init__(self) -> None:
        super().__init__("RUSH_NOT_ALLOWED", RUSH_NOT_ALLOWED_MESSAGE)


class InvalidStatusTransitionError(BusinessError):
    def __init__(self, current: QuoteStatus, target: QuoteStatus) -> None:
        super().__init__(
            "INVALID_STATUS_TRANSITION",
            f"報價單目前為「{QUOTE_STATUS_LABELS[current]}」，"
            f"無法變更為「{QUOTE_STATUS_LABELS[target]}」。只有待審核的報價單可以核准或退回。",
        )


class QuoteNotFoundError(BusinessError):
    def __init__(self, quote_id: int) -> None:
        super().__init__("QUOTE_NOT_FOUND", f"找不到報價單（id={quote_id}）。", status_code=404)
