"""FastAPI 進入點。"""

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.errors import BusinessError
from app.routers import quotes

app = FastAPI(
    title="PCB 工單報價試算系統 API",
    version="1.0.0",
    description="報價與交期計算邏輯的唯一來源。前端的即時試算也呼叫本 API。",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(BusinessError)
async def business_error_handler(_: Request, exc: BusinessError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": {"code": exc.code, "message": exc.message}},
    )


@app.get("/api/health", tags=["health"], summary="健康檢查")
def health() -> dict[str, str]:
    return {"status": "ok"}


app.include_router(quotes.router)
