# 實作計畫 — PCB 工單報價試算系統

> 依據 `AGENT.md` 第 13 節開發順序拆解。每個階段完成後，先確認「檢查點」全部通過，再進入下一階段。
> 預計完成：**2026/12/6（日）20:00**；實際於 **2026/12/4** 完成全部階段，之後進入測試階段（見 `docs/測試結案報告.md`）。
> 本文件的檔名、函式與常數名稱已依實際程式碼更新。

---

## 開發環境

| 項目 | 版本 / 位置 |
|---|---|
| Python | 3.13.9（venv：`backend/.venv`） |
| Node.js | v24.14.1 |
| Docker | 29.4.0 |

**venv 使用方式（Windows）**

```powershell
# 不必 activate，直接用 venv 內的 python
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
backend\.venv\Scripts\python.exe -m pytest backend\tests
```

> ⚠️ 本機的 Windows 應用程式控制原則會擋下 `backend\.venv\Scripts\pip.exe`，
> 所以一律改用 `python -m pip`、`python -m pytest`、`python -m uvicorn`、`python -m alembic`。

---

## 階段 0：環境準備

**目標**：專案可以開始開發，已知的假設都有記錄。

- [x] 建立 `backend/.venv`（Python 3.13.9）
- [x] 根目錄 `.gitignore`（`.venv/`、`__pycache__/`、`.env`、`node_modules/`、`dist/`）
- [x] `git init`，第一個 commit：`AGENT.md`、`.gitignore`、`docs/`
- [x] 建立 `docs/assumptions.md` 初版，列出 AGENT.md 已訂的假設：
  1. 剛好 1000 片歸入 85 折（需求規格寫「> 1,000」與「500 ~ 999」，1000 片沒有定義）
  2. 總金額用 `ROUND_HALF_UP` 四捨五入到整數元，中間值保留兩位小數
  3. 交期「每 500 片 1 天」採無條件進位（依「501 片 = 7 天」範例），所以 1 片也是 6 天
  4. 「急件最低 3 天」在目前規則下不會觸發（急件後最少 4 天），但程式仍保留
  5. 客戶等級不影響計價，只記錄
  6. 海外空運不加價，只多 3 天交期
  7. `quote_no` 用全域自增 id，不會每天從 0001 重新編號
  8. 計算結果建立時存成快照，之後改單價表不影響舊報價單
- [x] 建立 `docs/ai-collaboration.md` 空白骨架，開發過程中隨時追加

**檢查點**：`git log` 有第一個 commit；`assumptions.md` 有 8 條假設（開發過程中再補上時區、狀態轉換等，目前為 A1～A13）。

---

## 階段 1：後端骨架 + 計算核心

**目標**：報價與交期的計算邏輯是純函式，第 1–11 組測試案例全部通過。

**檔案**

| 檔案 | 內容 |
|---|---|
| `backend/requirements.txt` | fastapi、uvicorn[standard]、pydantic>=2、sqlalchemy>=2、pymysql、cryptography、alembic、pydantic-settings、pytest、httpx |
| `backend/app/__init__.py`、`services/__init__.py`、`routers/__init__.py` | 空檔 |
| `backend/app/enums.py` | `CustomerTier`、`ProductType`、`DeliveryRegion`、`QuoteStatus`（`str, Enum`）＋ 中文標籤 dict（文字照需求規格原文） |
| `backend/app/errors.py` | `BusinessError(code, message, status_code=400)`、`RushNotAllowedError`、`InvalidStatusTransitionError`、`QuoteNotFoundError`(404) |
| `backend/app/services/pricing.py` | ★ 純函式，不碰 DB |
| `backend/tests/test_pricing.py` | ★ 第 1–11 組 |

**`pricing.py` 重點**

- `BASE_UNIT_PRICES: dict[ProductType, Decimal]`：500 / 200 / 850，單價表只放這裡
- `DISCOUNT_TIERS` ＋ `get_discount_rate(quantity)`：≥1000 → `0.85`；500–999 → `0.92`；<500 → `1.00`
- `RUSH_SURCHARGE_RATE = Decimal("0.20")`、`RUSH_NOT_ALLOWED_PRODUCTS = {RIGID_FLEX}`
- `BASE_LEAD_TIME_DAYS = 5`、`QUANTITY_PER_EXTRA_DAY = 500`、`RUSH_DAYS_REDUCTION = 2`、`MIN_RUSH_LEAD_TIME_DAYS = 3`、`OVERSEAS_AIR_EXTRA_DAYS = 3`
- `calculate_quote(input) -> QuoteCalculation`（frozen dataclass）
  1. `RIGID_FLEX` + `is_rush` → `ensure_rush_allowed()` 拋 `RushNotAllowedError`
  2. `unit_price = base × rate`（兩位小數）
  3. `subtotal = unit_price × quantity`（兩位小數）
  4. `rush_surcharge = subtotal × 0.2`（非急件為 0）
  5. `total_amount = (subtotal + rush_surcharge).quantize(Decimal("1"), ROUND_HALF_UP)`
- `calculate_lead_time_days(quantity, is_rush, delivery_region)`：`5 + (-(-quantity // 500))` → 急件 `max(days-2, 3)` → 海外 `+3`
- 客戶等級擴充點：`apply_customer_tier_adjustment(amount, customer_tier)` 目前原樣回傳，加註解說明「需求規格未定義，不得自行加入折扣」
- 全程 `Decimal`，不能出現 `float`

**檢查點**

```powershell
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd backend; .venv\Scripts\python.exe -m pytest tests\test_pricing.py -v
```

第 1–11 組全綠。

---

## 階段 2：資料表、Migration、API

**目標**：6 支 API 都能用，API 測試全綠。

**檔案**

| 檔案 | 內容 |
|---|---|
| `app/config.py` | `pydantic-settings` 讀 `DATABASE_URL`、`CORS_ORIGINS` |
| `app/db.py` | `engine`、`SessionLocal`、`get_db()` dependency |
| `app/models.py` | `Quote` ORM（欄位照 AGENT.md §6）；`CheckConstraint("quantity >= 1")`；`status`、`created_at` 加 index；`quote_no` nullable + unique |
| `alembic/`、`alembic.ini` | `env.py` 從 `config` 讀 URL；第一個 migration 建 `quotes` 資料表 |
| `app/schemas.py` | `QuoteInput`（quantity 用 `StrictInt` + `Field(ge=1)`，擋 0、負數、小數）、`QuoteCalculationOut`、`QuoteOut`、`QuoteListOut`（items、total、page、page_size）、`StatusUpdateIn`（只接受 `APPROVED`/`REJECTED`）、`OptionsOut` |
| `app/services/quote_service.py` | `create_quote`：呼叫 pricing → INSERT（quote_no=NULL）→ `flush()` 取 id → 設 `Q-{created_at:%Y%m%d}-{id:04d}` → commit。`list_quotes`、`get_quote`、`update_status`（只允許 `PENDING →` 另兩種，其他拋 `INVALID_STATUS_TRANSITION`） |
| `app/routers/quotes.py` | `GET /api/options`、`POST /api/quotes/preview`、`POST /api/quotes`、`GET /api/quotes`、`GET /api/quotes/{id}`、`PATCH /api/quotes/{id}/status` |
| `app/main.py` | FastAPI app、CORS、註冊 router、`BusinessError` exception handler → `{"detail": {"code", "message"}}` |
| `tests/conftest.py` | SQLite in-memory（`StaticPool`）＋ 覆寫 `get_db` |
| `tests/test_api.py` | 見下方 |

**`test_api.py` 案例**

- 第 11 組：preview 與 create 都回 400，`detail.code == "RUSH_NOT_ALLOWED"`、message 正確
- 第 12 組：quantity = 0、-1、1.5、`"abc"` → 422
- 建立後回傳 `quote_no` 格式正確，`GET /api/quotes/{id}` 查得到
- 前端傳入的計算欄位（例如 `total_amount`）被忽略，以後端重算的值為準
- `status` 篩選結果正確，依 `created_at` 倒序，分頁正確
- `PENDING → APPROVED` 成功；`APPROVED → REJECTED` 回 400 `INVALID_STATUS_TRANSITION`
- 不存在的 id → 404 `QUOTE_NOT_FOUND`
- `GET /api/options` 中文標籤跟需求規格原文一致

**檢查點**：`python -m pytest -v` 全綠；`python -m uvicorn app.main:app --reload` 能開 `http://localhost:8000/docs`。

> 本機沒有 MySQL 時，可以先用 `DATABASE_URL=sqlite:///./dev.db` 開發。

---

## 階段 3：Docker Compose（MySQL + 後端）

**檔案**

- `backend/Dockerfile`：`python:3.13-slim`，安裝 requirements，啟動指令 `alembic upgrade head && (可選 seed) && uvicorn app.main:app --host 0.0.0.0 --port 8000`
- `backend/app/seed.py`（可選）：資料表是空的時候，塞入幾筆不同狀態的範例報價單（透過 `quote_service` 建立，確保計算正確）
- `docker-compose.yml`
  - `mysql`：`mysql:8.0`，`--character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci`，port `3307:3306`，`healthcheck: mysqladmin ping`，volume 存資料
  - `backend`：`depends_on: mysql: condition: service_healthy`，port `8000:8000`，`healthcheck` 呼叫 `/api/health`；環境變數以 `${VAR:-預設值}` 帶入，不需要 `.env` 也能啟動
  - 對外埠號可用 `MYSQL_PORT`／`BACKEND_PORT`／`FRONTEND_PORT` 覆寫（預設 3307／8000／5173）
- `.env.example`：`MYSQL_ROOT_PASSWORD`、`MYSQL_DATABASE`、`MYSQL_USER`、`MYSQL_PASSWORD`、`CORS_ORIGINS`、`SEED_SAMPLE_DATA`、三個埠號（範例值，不放真實密碼）；`DATABASE_URL` 由 compose 依上述變數組出

**檢查點**：`docker compose up --build mysql backend` 啟動成功；Swagger 建立的報價單存進 MySQL，中文正常顯示。

---

## 階段 4：前端 — 報價表單 + 即時試算

**準備**

```powershell
npm create vite@latest frontend -- --template react-ts
cd frontend; npm i antd react-router-dom; npm i -D openapi-typescript
```

- `package.json` 加入 `"gen:api": "openapi-typescript http://localhost:8000/openapi.json -o src/api/schema.d.ts"`
- 本機啟動後端 → `npm run gen:api` → **提交 `src/api/schema.d.ts`**

**檔案**

| 檔案 | 內容 |
|---|---|
| `src/api/client.ts` | `fetch` 包裝；解析 `{detail:{code,message}}` 與 422 錯誤；型別取自 `schema.d.ts` |
| `src/types/options.ts` | 聯合型別（`type DeliveryRegion = 'TAIWAN' \| 'OVERSEAS_AIR'` 等）＋ 中文標籤（備用；有 `/api/options` 時以後端為準） |
| `src/hooks/useDebouncedValue.ts` | 300ms debounce |
| `src/pages/QuoteFormPage.tsx` | 見下方 |
| `src/components/CalculationDetail.tsx` | 顯示基礎單價、折扣率、折扣後單價、小計、急件加價、**總金額**、**交期天數** |
| `src/App.tsx` | antd Layout + 路由（`/` 表單、`/quotes` 列表） |

**`QuoteFormPage` 行為**

- 下拉選單選項來自 `/api/options`
- 數量：`InputNumber` `min=1 precision=0`，加上 Form rule 即時提示「請輸入正整數」
- 表單值變動 → debounce 300ms → 呼叫 `/api/quotes/preview` → 更新明細（前端**不自行計算**）
- 軟硬結合板 + 急件：急件旁顯示紅字「軟硬結合板因製程固定，不接受急件。」，送出按鈕 disabled，不呼叫 preview
- 後端仍回 `RUSH_NOT_ALLOWED` → `message.error(message)`
- 送出成功 → 顯示報價單號 + 「前往列表」按鈕

**檢查點**：輸入第 1 組（一般雙面板 600 急件 台灣）→ 明細顯示 132,480 / 5 天。`npm run build` 沒有型別錯誤。

---

## 階段 5：前端 — 歷史列表 + 篩選 + 審核

**`QuoteListPage`**

- antd `Table`：報價單號、建立時間、客戶等級、產品類型、數量、急件、交貨地區、總金額、交期天數、審核狀態（Tag 顏色）
- 狀態篩選 `Segmented` / `Radio`：全部 / 待審核 / 已核准 / 已退回 → 帶入 `status` query
- 分頁使用後端 `page`、`page_size`、`total`
- 金額 `toLocaleString('zh-TW')` 千分位
- 待審核的資料列顯示「核准」/「退回」按鈕 → Modal 輸入備註 → `PATCH /status` → 重新載入

**檢查點**：篩選、分頁、核准、退回都正常；已審核的資料列不再顯示操作按鈕。

---

## 階段 6：前端加入 Docker Compose

- `frontend/Dockerfile`：multi-stage（`node:20-alpine` build → `nginx:1.27-alpine` 提供靜態檔）
- `frontend/nginx.conf`：`/api/`、`/docs`、`/openapi.json` 同源代理到 `backend:8000`，SPA 路由 `try_files` 回 `index.html`
- API base URL：`VITE_API_BASE_URL` 預設為空字串（同源呼叫 `/api`，由 nginx 或 Vite 開發伺服器代理）；後端 CORS 仍允許 `http://localhost:5173`，供直接呼叫後端時使用
- compose 加入 `frontend` 服務，port `5173:80`，`depends_on: backend: condition: service_healthy`

**檢查點**：`docker compose down -v; docker compose up --build` 從零啟動一次成功，`http://localhost:5173` 可以完整操作。

---

## 階段 7：文件與交付

- `README.md`：
  1. 專案簡介 + 截圖
  2. 技術架構與選型理由
  3. `docker compose up --build` + 手動啟動步驟
  4. 存取網址（前端、Swagger）
  5. 業務規則 + 假設清單連結
  6. 測試方法
  7. 設計重點：計算邏輯只在後端一處、Decimal、前後端雙重驗證、快照
- `docs/screenshots/`：表單試算、急件阻擋、列表篩選、審核 Modal
- `docs/assumptions.md`：補上開發過程中新增的決策
- `docs/ai-collaboration.md`：問題拆解過程、1～2 個關鍵 Prompt、發現的規格矛盾（例如 1000 片沒有定義、最低 3 天不會觸發）

---

## 附錄 A：驗收測試案例對照（AGENT.md §9）

| # | 產品 | 數量 | 急件 | 地區 | 總金額 | 交期 | 測試檔 |
|---|---|---|---|---|---|---|---|
| 1 | 一般雙面板 | 600 | 是 | 台灣本島 | 132,480 | 5 | test_pricing |
| 2 | 高階多層板 | 1200 | 否 | 海外空運 | 510,000 | 11 | test_pricing |
| 3 | 一般雙面板 | 501 | 否 | 台灣本島 | 92,184 | 7 | test_pricing |
| 4 | 一般雙面板 | 499 | 否 | 台灣本島 | 99,800 | 6 | test_pricing |
| 5 | 一般雙面板 | 500 | 否 | 台灣本島 | 92,000 | 6 | test_pricing |
| 6 | 一般雙面板 | 999 | 否 | 台灣本島 | 183,816 | 7 | test_pricing |
| 7 | 一般雙面板 | 1000 | 否 | 台灣本島 | 170,000 | 7 | test_pricing |
| 8 | 一般雙面板 | 1001 | 否 | 台灣本島 | 170,170 | 8 | test_pricing |
| 9 | 軟硬結合板 | 1000 | 否 | 海外空運 | 722,500 | 10 | test_pricing |
| 10 | 高階多層板 | 1 | 是 | 台灣本島 | 600 | 4 | test_pricing |
| 11 | 軟硬結合板 | 任意 | 是 | 任意 | `RUSH_NOT_ALLOWED` | — | test_pricing（例外）+ test_api（400） |
| 12 | 任意 | 0、負數、小數 | — | — | 422 | — | test_api |

## 附錄 B：完成標準（AGENT.md §14）

- [x] `docker compose up --build` 一次啟動成功（以替代埠號 3308/8001/5174 驗證）
- [x] 第 9 節所有測試案例通過（開發完成時 pytest 136 passed；測試階段補 2 個狀態轉換案例後為 138 passed）
- [x] 軟硬結合板 + 急件在前端與後端都被擋下，並顯示原因（後端 TC-25；前端 TC-26，e2e `03-rush-rule.spec.ts`）
- [x] 即時試算顯示計算明細（TC-35，e2e `02-pricing-ui.spec.ts`、`05-live-preview.spec.ts`）
- [x] 列表可依審核狀態篩選，可核准 / 退回（TC-36～TC-38、TC-44，e2e `07`～`09`）
- [x] README、assumptions、ai-collaboration 文件完整（README 截圖由 `e2e` 的 `npm run screenshots` 產生）

- [x] 持續整合：GitHub Actions（`.github/workflows/ci.yml`）每次 push 執行 pytest、前端型別檢查與建置、Playwright 系統測試

## 附錄 C：時程建議

| 日期 | 階段 | 實際 |
|---|---|---|
| 12/4（五） | 0、1、2 | 12/4 完成 |
| 12/5（六） | 3、4、5、6 | 12/4 完成 |
| 12/6（日）白天 | 7、整體驗收 | 12/4 完成，接著依 STLC 完成測試階段 |
| 12/6（日）傍晚 | 緩衝，20:00 前完成交付 | — |
