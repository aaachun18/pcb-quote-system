"""時間工具。

假設 A12：一律以台灣時間（UTC+8）記錄，不依賴容器時區設定。
台灣沒有日光節約時間，因此用固定時差即可，也不需要額外的 tzdata。
"""

from datetime import datetime, timedelta, timezone

TAIPEI_TZ = timezone(timedelta(hours=8), name="Asia/Taipei")


def now_taipei() -> datetime:
    """回傳台灣目前時間（不含時區資訊，對應 MySQL DATETIME）。"""
    return datetime.now(TAIPEI_TZ).replace(tzinfo=None, microsecond=0)
