# PCB 工單報價試算系統

[![CI](https://github.com/aaachun18/excel-to-web/actions/workflows/ci.yml/badge.svg)](https://github.com/aaachun18/excel-to-web/actions/workflows/ci.yml)

把製造業依賴的 Excel 報價試算（巢狀 IF、VLOOKUP、ROUNDUP，以及老員工口頭交代的例外規則）轉成輕量級 Web 系統：
**計算邏輯集中在後端一處、每條規則都有測試、多人可同時使用，並保留每張報價單的計算快照。**

## 3 步驟啟動

> 唯一前置需求：[Docker Desktop](https://www.docker.com/products/docker-desktop/)。不需要建立 `.env`。

```bash
git clone https://github.com/aaachun18/excel-to-web.git
cd excel-to-web
docker compose up --build        # 第一次約需數分鐘建置映像
```

看到 `frontend` 啟動後，打開 **[http://localhost:5173](http://localhost:5173)**（資料庫已預先放入 6 筆範例報價單）。
API 文件（Swagger）：[http://localhost:8000/docs](http://localhost:8000/docs)　｜　停止並清除資料：`docker compose down -v`

**建議驗收操作（約 2 分鐘）**

| # | 操作 | 預期結果 |
|---|---|---|
| 1 | 一般雙面板、600 片、勾選急件、台灣本島 | 即時試算顯示 **132,480 元、5 天** |
| 2 | 承上，交貨地區改為海外空運 | 交期變為 **8 天** |
| 3 | 產品改為軟硬結合板並勾選急件 | 顯示「軟硬結合板因製程固定，不接受急件。」，送出按鈕停用 |
| 4 | 取消急件後送出 | 產生報價單號 `Q-YYYYMMDD-xxxx`，出現在歷史列表 |
| 5 | 歷史列表依「待審核」篩選，對該筆按核准／退回 | 狀態更新，已審核者不可再改 |

埠號被占用、不使用 Docker 等情況，見下方[啟動細節](#啟動細節)。

## 繳交項目對照

| 作業要求 | 本專案對應 |
|---|---|
| 5 個輸入欄位（客戶等級、產品類型、數量、急件、交貨地區） | 新增報價表單；後端 Pydantic 嚴格驗證（數量須為正整數） |
| 基礎單價表（VLOOKUP） | `backend/app/services/pricing.py` 開頭的單價常數表 |
| 數量階梯折扣（巢狀 IF） | 同上；1000 片的歸屬見[假設 A1](docs/assumptions.md) |
| 急件加價 20% | 同上 |
| 軟硬結合板不接受急件（隱藏規則） | 前端即時提示並停用送出；後端回傳 HTTP 400 `RUSH_NOT_ALLOWED` |
| 交期天數（ROUNDUP） | `5 + ceil(數量/500)` → 急件 −2（最低 3）→ 海外 +3 |
| 表單＋即時試算 | 欄位變動 300ms 後呼叫後端試算 API（前端不自行計算） |
| 歷史報價列表，可依審核狀態篩選 | 全部／待審核／已核准／已退回篩選、分頁，並可核准／退回 |
| 資料表設計與存入資料庫 | MySQL 8.0 + Alembic migration；存入完整計算結果快照 |
| 原始碼與啟動說明（含截圖／錄影） | 本 README：[截圖](#畫面截圖)、[操作錄影](#操作錄影約-1-分鐘) |
| AI 協作歷程與關鍵 Prompt | [docs/ai-collaboration.md](docs/ai-collaboration.md)，摘要見[下方](#ai-協作歷程摘要) |
| 規格未定義之處自行假設 | [docs/assumptions.md](docs/assumptions.md) |

## 畫面截圖

| 新增報價與即時試算 | 軟硬結合板急件阻擋 |
|---|---|
| ![新增報價與即時試算：一般雙面板 600 片急件，132,480 元、5 天](docs/screenshots/quote-form.png) | ![軟硬結合板勾選急件時顯示原因並停用送出](docs/screenshots/rush-blocked.png) |
| **歷史報價列表（狀態篩選、分頁）** | **審核視窗（核准／退回＋備註）** |
| ![歷史報價列表](docs/screenshots/quote-list.png) | ![審核視窗](docs/screenshots/review-modal.png) |

> 截圖由 `cd e2e && npm run screenshots` 對測試環境自動產生，介面改版後重跑即可更新。

## 操作錄影（約 1 分鐘）

![操作示範：即時試算 → 急件 → 海外空運 → 軟硬結合板急件阻擋 → 送出 → 列表篩選 → 審核](docs/demo/demo.gif)

高畫質版本：[docs/demo/demo.mp4](docs/demo/demo.mp4)。錄影由 `cd e2e && npm run demo` 以 Playwright 自動操作測試環境錄製（輸出 `e2e/test-results/demo-操作示範/video.webm`），再以 ffmpeg 轉成 MP4／GIF。

---

## 功能

- **新增報價 + 即時試算**：欄位變動 300ms 後呼叫後端試算 API，顯示基礎單價、折扣率、折扣後單價、小計、急件加價、總金額、預計交期。
- **例外規則阻擋**：選擇「軟硬結合板」時，急件旁即時提示「軟硬結合板因製程固定，不接受急件。」；同時勾選急件則禁止送出。後端同樣拒絕（HTTP 400 `RUSH_NOT_ALLOWED`）。
- **歷史報價列表**：依審核狀態篩選（全部 / 待審核 / 已核准 / 已退回）、分頁、金額千分位。
- **審核**：待審核的報價單可「核准 / 退回」並填寫備註；已審核的不可再改。

## 技術架構

```
瀏覽器 ──► frontend (nginx :5173)
             ├─ /           React SPA（靜態檔）
             └─ /api, /docs ──► backend (FastAPI :8000) ──► mysql (8.0 :3307)
```

| 層級 | 技術 | 選型理由 |
|---|---|---|
| 前端 | React 18 + TypeScript + Vite + Ant Design | Ant Design 的表單、表格、篩選元件適合後台系統，能快速做出完整的驗證與互動 |
| API 型別 | openapi-typescript | 由後端 `/openapi.json` 產生型別，前後端不需手動維護兩份定義 |
| 後端 | Python + FastAPI + Pydantic v2 | 以型別宣告完成輸入驗證，並自動產生 Swagger 文件 |
| ORM / Migration | SQLAlchemy 2.x + Alembic | 資料表結構有版本控制，啟動時自動套用 |
| 資料庫 | MySQL 8.0（utf8mb4） | 交易與唯一鍵確保報價單號不重複 |
| 測試 | pytest | 計算核心為純函式，不需資料庫即可完整測試 |
| 部署 | Docker Compose | 一行指令啟動三個服務 |

## 啟動細節

### 方式一：Docker（建議）

- 不需要先建立 `.env`，compose 檔內有預設值；要修改密碼或埠號時，把 `.env.example` 複製成 `.env` 再改。
- 啟動流程：MySQL 健康檢查通過 → 後端執行 migration 並塞入 6 筆範例報價單 → 後端健康 → 前端啟動。
- 若本機的 8000 / 5173 / 3307 已被占用，可改埠號：`BACKEND_PORT=8001 FRONTEND_PORT=5174 MYSQL_PORT=3308 docker compose up --build`（PowerShell 請先用 `$env:BACKEND_PORT='8001'` 設定）。

| 服務 | 網址 |
|---|---|
| 前端 | [http://localhost:5173](http://localhost:5173) |
| 後端 Swagger | [http://localhost:8000/docs](http://localhost:8000/docs) |
| MySQL | `localhost:3307`（帳密見 `.env.example`） |

停止並清除資料：`docker compose down -v`

### 方式二：手動啟動（不用 Docker）

需要 Python 3.11+、Node.js 20+。

```bash
# 後端（未設定 DATABASE_URL 時使用 SQLite：backend/dev.db）
cd backend
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt     # macOS / Linux：.venv/bin/python
.venv/Scripts/python -m alembic upgrade head
.venv/Scripts/python -m uvicorn app.main:app --reload --port 8000

# 前端（另開終端機；開發伺服器會把 /api 代理到 http://localhost:8000）
cd frontend
npm install
npm run dev
```

- 要連 MySQL：設定環境變數 `DATABASE_URL=mysql+pymysql://user:pass@localhost:3307/pcb_quote?charset=utf8mb4`。
- 要塞範例資料：`SEED_SAMPLE_DATA=true python -m app.seed`。
- 後端不在 8000 時：在 `frontend/.env.local` 設定 `VITE_PROXY_TARGET=http://localhost:8001`。
- 後端 schema 變動後：啟動後端，執行 `npm run gen:api` 重新產生 `frontend/src/api/schema.d.ts` 並提交。

## 業務規則

| 項目 | 規則 |
|---|---|
| 基礎單價 | 高階多層板 500、一般雙面板 200、軟硬結合板 850（元/片） |
| 數量折扣 | ≥ 1000 片 85 折；500 ~ 999 片 92 折；< 500 片原價（規格寫「> 1,000」，剛好 1000 片歸入 85 折，理由見假設 A1） |
| 急件 | 折扣後金額 × 1.2；**軟硬結合板不接受急件** |
| 總金額 | 中間值保留兩位小數，總金額四捨五入至整數元 |
| 交期 | `5 + ceil(數量 / 500)` 天 → 急件減 2 天（最低 3 天）→ 海外空運加 3 天 |
| 客戶等級 | 僅記錄，不影響計價 |

計算範例（一般雙面板 600 片、急件、台灣本島）：
`200 × 0.92 = 184` → `184 × 600 = 110,400` → `+ 20% = 132,480 元`；交期 `5 + 2 − 2 = 5 天`。

**規格假設清單**：PDF 未定義或有歧義之處（例如剛好 1000 片的折扣、金額進位方式、交期進位方式），決策與理由見 [docs/assumptions.md](docs/assumptions.md)。

## API

| Method | Path | 說明 |
|---|---|---|
| GET | `/api/options` | 選項代碼與中文標籤 |
| POST | `/api/quotes/preview` | 只計算不存檔（即時試算） |
| POST | `/api/quotes` | 建立報價單（後端重新計算後存入） |
| GET | `/api/quotes?status=&page=&page_size=` | 列表，依建立時間倒序 |
| GET | `/api/quotes/{id}` | 單筆查詢 |
| PATCH | `/api/quotes/{id}/status` | 審核：`{ "status": "APPROVED" \| "REJECTED", "review_note": "..." }` |

錯誤格式：業務規則錯誤 HTTP 400、找不到資料 HTTP 404，皆為
`{ "detail": { "code": "RUSH_NOT_ALLOWED", "message": "軟硬結合板因製程固定，不接受急件。" } }`；
欄位格式錯誤沿用 FastAPI 預設 HTTP 422。

## 執行測試

```bash
cd backend
.venv/Scripts/python -m pytest          # 全部（138 個）
.venv/Scripts/python -m pytest tests/test_pricing.py -v   # 只跑計算規則
```

- `tests/test_pricing.py`：驗收案例 1～11（直接呼叫純函式），加上折扣邊界、交期邊界、四捨五入、客戶等級不影響價格等。
- `tests/test_api.py`：案例 11（HTTP 400 與錯誤格式）、案例 12（數量 0 / 負數 / 小數 / 字串 → 422）、建立後查詢、前端傳入的計算結果被忽略、狀態篩選與分頁、非法狀態轉換、404。使用 SQLite in-memory，不需 MySQL。

前端型別檢查：`cd frontend && npm run typecheck`

### 系統測試（瀏覽器＋MySQL）

`e2e/` 以 Playwright 依[測試案例設計規格書](docs/測試案例設計規格書.md)自動執行 UI 與 MySQL 檢查點（50 個測試），對象是隔離的測試環境。**會清空測試資料庫**（只動 `pcb-quote-test`），詳見 [`e2e/README.md`](e2e/README.md)。

```bash
docker compose -p pcb-quote-test --env-file .env.test up -d --build --wait
cd e2e
npm install && npx playwright install chromium   # 第一次
npm test
```

## 設計重點

1. **計算邏輯只有一處**：所有公式都在 `backend/app/services/pricing.py`，是不碰資料庫的純函式。試算 API 與建立 API 都呼叫它；前端的即時試算也呼叫後端，不自己算。單價表、折扣級距、急件倍率等常數集中定義在檔案開頭，取代 Excel 中散落的魔術數字。
2. **Decimal 金額計算**：全程使用 `Decimal`，不使用 float；四捨五入用 `ROUND_HALF_UP`（與 Excel `ROUND` 一致），並有測試確保不是銀行家捨入（軟硬結合板 1001 片：723,222.5 → 723,223）。交期進位用整數運算 `-(-q // 500)`。
3. **前後端雙重驗證**：前端即時提示數量格式與急件限制以改善體驗；後端用 Pydantic 嚴格驗證（`1.5`、`"100"`、`true` 都不會被隱性轉型）並在計算核心檢查例外規則，任何呼叫路徑都無法繞過。
4. **計算結果快照**：報價單建立時，單價、折扣率、小計、急件加價、總金額、交期全部存入資料表，日後調整單價表不影響歷史報價。後端忽略前端傳入的任何計算欄位。
5. **並發安全的報價單號**：同一交易內 INSERT → 取得自增 id → 組出 `Q-YYYYMMDD-{id:04d}`；不使用 `COUNT(*) + 1`，多人同時建立也不會撞號。審核時以 `SELECT ... FOR UPDATE` 鎖定，避免兩人同時審核同一張。

## 專案結構

```
backend/
  app/
    services/pricing.py        ★ 計價與交期規則（純函式）
    services/quote_service.py  建立、查詢、審核
    routers/quotes.py          API
    enums.py  schemas.py  models.py  errors.py  config.py  db.py  seed.py
  alembic/                     migration
  tests/test_pricing.py        ★ 規則單元測試
  tests/test_api.py            API 整合測試
e2e/
  tests/                       ★ 系統測試（Playwright，對應 TC-01～TC-44）
  support/                     共用操作、API、環境重置
  screenshots/                 產生 README 截圖（npm run screenshots）
  demo/                        操作示範錄影（npm run demo）
frontend/
  src/api/                     API client + 產生的型別（schema.d.ts）
  src/pages/                   QuoteFormPage、QuoteListPage
  src/components/              計算明細、審核對話框
docs/
  screenshots/                 README 截圖、測試證據截圖（exec/）
  demo/                        操作錄影（demo.mp4、demo.gif）
  assumptions.md               規格假設與決策
  ai-collaboration.md          AI 協作歷程（開發＋測試階段）
  implementation-plan.md       實作計畫
  RTM需求追溯矩陣.md           需求追溯矩陣（STLC 1）
  測試計畫書.md                測試計畫（STLC 2）
  測試案例設計規格書.md        44 個測試案例（STLC 3）
  測試環境設定文件.md          測試環境（STLC 4）
  冒煙測試結果.md              冒煙測試（STLC 4）
  測試執行紀錄.md              第 1、2 輪執行與缺陷（STLC 5）
  測試結案報告.md              結案報告（STLC 6）
```

## AI 協作歷程摘要

以 Claude Code 作為開發代理，完整紀錄見 [docs/ai-collaboration.md](docs/ai-collaboration.md)。

**拆解方式**：先把作業需求、Excel 規則與口頭交代的例外整理成規格文件 `AGENT.md`（含 12 組邊界驗收案例）→ 讓 AI 以 plan mode 產出分階段實作計畫，人工確認後才實作 → 計算邏輯先寫成純函式並測試全綠，再接 API 與前端。

**最關鍵的 Prompt**（寫在 `AGENT.md` 中的約束）：

> 計算邏輯只存在後端一處（single source of truth）。前端不得自行實作計價或交期公式，即時試算也呼叫後端 API。
> 所有規則都可被測試。計算邏輯寫成不依賴資料庫的純函式，並有完整單元測試。
> 實作時以本文件為準；遇到本文件未定義的情況，先記錄到 `docs/assumptions.md` 再決定做法，不要默默假設。

**為什麼關鍵**：AI 很容易順手在前端再寫一份公式做即時試算，或自行補上看似合理的規則（例如 VIP 打折）。事先寫明禁止事項和記錄假設的流程，比事後修正有效。

## 文件

- [規格假設與決策紀錄](docs/assumptions.md)
- [AI 協作歷程](docs/ai-collaboration.md)：問題拆解、關鍵 Prompt、開發與[測試階段](docs/ai-collaboration.md#4-測試階段)的協作節點
- [實作計畫](docs/implementation-plan.md)

### 測試文件（依 STLC 流程）

- [需求追溯矩陣（RTM）](docs/RTM需求追溯矩陣.md)
- [測試計畫書](docs/測試計畫書.md)
- [測試案例設計規格書](docs/測試案例設計規格書.md)
- [測試環境設定文件](docs/測試環境設定文件.md)
- [冒煙測試結果](docs/冒煙測試結果.md)
- [測試執行紀錄](docs/測試執行紀錄.md)
- [測試結案報告](docs/測試結案報告.md)：結案摘要、缺陷分析、經驗回顧
