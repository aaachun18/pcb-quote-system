# AGENT.md — PCB 工單報價試算系統

> 本文件是給 AI 開發代理（Claude Code）的專案說明，描述專案目標、業務規則、技術架構與開發規範。
> 實作時以本文件為準；遇到本文件未定義的情況，**先記錄到 `docs/assumptions.md` 再決定做法，不要默默假設**。

---

## 1. 專案背景與目標

這是欣興電子的面試實作作業。情境：製造業的生管與工程團隊依賴大型 Excel 計算報價與交期，常發生公式被誤改、版本混亂、無法多人協作的問題。

**目標：把 Excel 的報價試算邏輯（巢狀 IF、VLOOKUP、ROUNDUP 與老員工口頭交代的例外規則）轉成輕量級 Web 系統。**

核心原則：

1. **計算邏輯只存在後端一處**（single source of truth）。前端不得自行實作計價或交期公式，即時試算也呼叫後端 API。
2. **所有規則都可被測試**。計算邏輯寫成不依賴資料庫的純函式，並有完整單元測試。
3. **前後端都要驗證**。前端驗證是為了使用者體驗，後端驗證才是最終防線。
4. **一鍵啟動**。面試官以 `docker compose up` 即可執行。

繳交期限：2026/12/9（三）12:00。

---

## 2. 技術選型

| 層級 | 技術 |
|---|---|
| 前端 | React 18 + TypeScript + Vite（`react-ts` 範本），UI 套件使用 Ant Design |
| 後端 | Python 3.11+、FastAPI、Pydantic v2、SQLAlchemy 2.x（同步）、PyMySQL |
| 資料庫 | MySQL 8.0（utf8mb4） |
| 資料表建立 | Alembic migration |
| 測試 | 後端 pytest；前端不強制測試 |
| 部署 | Docker Compose（mysql / backend / frontend 三個服務） |
| 前端型別 | 以 `openapi-typescript` 從 FastAPI 的 `/openapi.json` 產生 API 型別 |

---

## 3. 專案結構

```
project/
├─ backend/
│  ├─ app/
│  │  ├─ main.py              # FastAPI 進入點、CORS、router 註冊
│  │  ├─ config.py            # 環境變數設定（DB 連線等）
│  │  ├─ db.py                # engine / session
│  │  ├─ enums.py             # 所有選項的 Enum 與中文顯示名稱
│  │  ├─ models.py            # SQLAlchemy ORM
│  │  ├─ schemas.py           # Pydantic request / response
│  │  ├─ errors.py            # 業務錯誤類別與統一錯誤回應
│  │  ├─ services/
│  │  │  ├─ pricing.py        # ★ 純函式：報價與交期計算（不碰 DB）
│  │  │  └─ quote_service.py  # 建立、查詢、審核報價單（呼叫 pricing + DB）
│  │  └─ routers/
│  │     └─ quotes.py
│  ├─ alembic/
│  ├─ tests/
│  │  ├─ test_pricing.py      # ★ 規則單元測試
│  │  └─ test_api.py          # API 整合測試（可用 SQLite 或測試 DB）
│  ├─ requirements.txt
│  └─ Dockerfile
├─ frontend/
│  ├─ src/
│  │  ├─ api/                 # API client 與產生的型別
│  │  ├─ types/               # 選項型別與中文標籤對照
│  │  ├─ pages/
│  │  │  ├─ QuoteFormPage.tsx # 新增報價 + 即時試算
│  │  │  └─ QuoteListPage.tsx # 歷史報價列表 + 狀態篩選 + 審核
│  │  └─ components/
│  ├─ package.json
│  └─ Dockerfile
├─ docs/
│  ├─ assumptions.md          # 規格假設與決策紀錄
│  ├─ ai-collaboration.md     # AI 協作歷程（繳交項目）
│  └─ screenshots/
├─ docker-compose.yml
├─ .env.example
└─ README.md
```

---

## 4. 選項定義（Enum）

資料庫與 API 一律使用**英文代碼**；畫面顯示文字**必須與作業 PDF 原文一致**。

| 欄位 | 代碼 | 顯示名稱（PDF 原文） |
|---|---|---|
| 客戶等級 `customer_tier` | `VIP` | VIP |
| | `REGULAR` | 一般 |
| | `NEW` | 新客戶 |
| 產品類型 `product_type` | `HIGH_END_MULTILAYER` | 高階多層板 |
| | `DOUBLE_SIDED` | 一般雙面板 |
| | `RIGID_FLEX` | 軟硬結合板 |
| 交貨地區 `delivery_region` | `TAIWAN` | 台灣本島 |
| | `OVERSEAS_AIR` | 海外空運 |
| 審核狀態 `status` | `PENDING` | 待審核 |
| | `APPROVED` | 已核准 |
| | `REJECTED` | 已退回 |

中文標籤對照在後端 `enums.py` 和前端 `types/` 各有一份；後端提供 `GET /api/options` 時，前端以後端為準。

---

## 5. 業務規則（★ 核心，必須精確實作）

### 5.1 輸入欄位

| 欄位 | 型別 | 規則 |
|---|---|---|
| `customer_tier` | Enum | 必填 |
| `product_type` | Enum | 必填 |
| `quantity` | int | 必填，**正整數**（≥ 1），單位：片 |
| `is_rush` | bool | 必填 |
| `delivery_region` | Enum | 必填 |

### 5.2 基礎單價（對應 Excel VLOOKUP）

| 產品類型 | 基礎單價（元/片） |
|---|---|
| 高階多層板 | 500 |
| 一般雙面板 | 200 |
| 軟硬結合板 | 850 |

單價表以常數 dict 集中定義於 `pricing.py`，不得散落各處。

### 5.3 數量階梯折扣

| 數量 | 折扣率 |
|---|---|
| ≥ 1000 片 | 0.85（85 折） |
| 500 ~ 999 片 | 0.92（92 折） |
| < 500 片 | 1.00（原價） |

> 假設：PDF 寫「> 1,000」與「500 ~ 999」，剛好 1000 片未定義，**本系統歸入 85 折**。

### 5.4 急件與排他規則

- 急件：**總金額 × 1.2**（加收 20%，在折扣之後套用）。
- **例外規則**：軟硬結合板（`RIGID_FLEX`）因製程固定，**不接受急件**。
  - 後端：`RIGID_FLEX` + `is_rush=true` 一律拒絕，回傳 HTTP 400，錯誤碼 `RUSH_NOT_ALLOWED`，訊息：「軟硬結合板因製程固定，不接受急件。」
  - 前端：選擇軟硬結合板時，急件選項旁即時顯示上述原因（紅字或提示），並禁止送出；若後端仍回傳此錯誤，以 message/notification 顯示原因。

### 5.5 金額計算

```
discounted_unit_price = base_unit_price × discount_rate
subtotal              = discounted_unit_price × quantity
rush_surcharge        = subtotal × 0.2   （非急件為 0）
total_amount          = subtotal + rush_surcharge
```

- 全程使用 `Decimal`，**禁止使用 float** 計算金額。
- `total_amount` 最後**四捨五入至整數元**（`ROUND_HALF_UP`）。中間值保留兩位小數。
- 假設：PDF 未定義金額進位方式，此為本系統決定，記錄於 `docs/assumptions.md`。

### 5.6 預計交期天數（對應 Excel ROUNDUP）

```
days = 5 + ceil(quantity / 500)          # 基礎 5 天 + 每 500 片 1 天，不足 500 片以 1 天計
if is_rush:  days = max(days - 2, 3)     # 急件減 2 天，最低 3 天
if delivery_region == OVERSEAS_AIR:  days += 3
```

- 依 PDF 範例「501 片 = 5 + 2 = 7 天」，採**無條件進位**；因此 1 片也是 6 天。
- 計算順序：先套急件與最低 3 天，再加海外空運 3 天。
- 觀察（寫入 assumptions）：基礎交期最少 6 天，急件後最少 4 天，「最低 3 天」在現行規則下不會觸發，但程式仍保留此限制，以便未來規則調整。
- 必須用整數運算實作進位（如 `-(-quantity // 500)`），避免浮點誤差。

### 5.7 其他假設

- **客戶等級不影響計價**：PDF 未定義其計價規則，本系統僅記錄。程式結構需方便未來加入等級折扣（例如在 `pricing.py` 預留擴充點），但**不得自行加入未定義的折扣**。
- **海外空運不加價**，只影響交期。
- 報價單建立後計算結果**以快照形式存入資料庫**，未來單價表變動不影響歷史報價。

---

## 6. 資料表設計

資料表 `quotes`：

| 欄位 | 型別 | 說明 |
|---|---|---|
| `id` | BIGINT PK AUTO_INCREMENT | |
| `quote_no` | VARCHAR(20) NULL UNIQUE | 報價單號，格式 `Q-YYYYMMDD-{id:04d}`（產生規則見下方） |
| `customer_tier` | VARCHAR(20) | Enum 代碼 |
| `product_type` | VARCHAR(30) | Enum 代碼 |
| `quantity` | INT | ≥ 1（加 CHECK constraint） |
| `is_rush` | BOOLEAN | |
| `delivery_region` | VARCHAR(20) | Enum 代碼 |
| `base_unit_price` | DECIMAL(12,2) | 快照 |
| `discount_rate` | DECIMAL(4,2) | 快照 |
| `unit_price` | DECIMAL(12,2) | 折扣後單價 |
| `subtotal` | DECIMAL(14,2) | |
| `rush_surcharge` | DECIMAL(14,2) | |
| `total_amount` | DECIMAL(14,0) | 四捨五入後總金額 |
| `lead_time_days` | INT | |
| `status` | VARCHAR(20) | 預設 `PENDING` |
| `review_note` | VARCHAR(255) NULL | 審核備註 |
| `reviewed_at` | DATETIME NULL | |
| `created_at` | DATETIME | 預設現在 |
| `updated_at` | DATETIME | 自動更新 |

索引：`status`、`created_at`。

**`quote_no` 產生規則**：

1. 在同一個交易內先 INSERT 報價單（`quote_no` 暫為 NULL），`flush()` 取得資料庫自增 `id`。
2. 以 `Q-{created_at:%Y%m%d}-{id:04d}` 組出單號並 UPDATE，再 commit。
3. **禁止使用 `COUNT(*) + 1` 或查詢當日最大號碼的方式產生流水號**，避免多人同時建立時發生唯一鍵衝突。
4. 流水號為全域 `id`，不會每日從 0001 重新編號（例如 `Q-20261204-0057`）；`id` 超過 9999 時自然延伸為 5 位數，欄位長度足夠。此為設計決策，記錄於 `docs/assumptions.md`。
5. `quote_no` 欄位允許 NULL 只是為了兩步驟寫入；交易完成後每筆資料都必須有值。MySQL 的 UNIQUE 索引允許多個 NULL，不會衝突。

---

## 7. API 規格

所有路徑以 `/api` 為前綴。

| Method | Path | 說明 |
|---|---|---|
| GET | `/api/options` | 回傳所有選項代碼與中文標籤 |
| POST | `/api/quotes/preview` | **只計算不存檔**，供前端即時試算 |
| POST | `/api/quotes` | 建立報價單（後端重新計算後存入，**不接受前端傳入的計算結果**） |
| GET | `/api/quotes` | 列表，支援 `status`、`page`、`page_size`，依 `created_at` 倒序 |
| GET | `/api/quotes/{id}` | 單筆查詢 |
| PATCH | `/api/quotes/{id}/status` | 審核：body `{ "status": "APPROVED" \| "REJECTED", "review_note": "..." }` |

**審核狀態轉換**：只允許 `PENDING → APPROVED` 或 `PENDING → REJECTED`；其他轉換回傳 400，錯誤碼 `INVALID_STATUS_TRANSITION`。

**錯誤回應格式**：

```json
{ "detail": { "code": "RUSH_NOT_ALLOWED", "message": "軟硬結合板因製程固定，不接受急件。" } }
```

- 業務規則錯誤：HTTP 400，使用上述格式。
- 欄位格式錯誤（數量非正整數、選項不存在等）：沿用 FastAPI 預設 HTTP 422。
- 找不到資料：HTTP 404，錯誤碼 `QUOTE_NOT_FOUND`。

**計算結果回應**（preview 與 create 共用欄位）需包含：`base_unit_price`、`discount_rate`、`unit_price`、`subtotal`、`rush_surcharge`、`total_amount`、`lead_time_days`，讓前端能顯示計算明細，而不只是最後總額。

---

## 8. 前端需求

### 8.1 新增報價頁（QuoteFormPage）

- 表單欄位依第 4、5 節；下拉選單顯示 PDF 原文。
- **即時試算**：欄位變動時，以 debounce（約 300ms）呼叫 `/api/quotes/preview`，在表單旁顯示：
  基礎單價、折扣率、折扣後單價、小計、急件加價、**總金額**、**預計交期天數**。
- 軟硬結合板 + 急件：即時顯示原因並禁止送出（見 5.4）。
- 數量欄位：只允許正整數，即時提示錯誤。
- 送出成功後顯示報價單號，可前往列表頁。

### 8.2 歷史報價列表頁（QuoteListPage）

- 表格欄位：報價單號、建立時間、客戶等級、產品類型、數量、急件、交貨地區、總金額、交期天數、審核狀態。
- **依審核狀態篩選**（全部 / 待審核 / 已核准 / 已退回）。
- 待審核的報價單提供「核准 / 退回」操作（可填備註）。
- 分頁。
- 金額以千分位顯示（例如 `132,480`）。

### 8.3 型別

- 所有選項使用聯合型別（例如 `type DeliveryRegion = 'TAIWAN' | 'OVERSEAS_AIR'`）。
- API 型別優先由 `openapi-typescript` 產生，避免手動維護兩份定義。
- 避免使用 `any`。

---

## 9. 驗收測試案例

測試歸屬：

- **第 1～11 組**：核心業務邏輯，直接呼叫 `pricing.py` 的純函式，寫入 `tests/test_pricing.py`。第 11 組在此層驗證會拋出業務錯誤 `RUSH_NOT_ALLOWED`。
- **第 12 組**：屬於 Pydantic 輸入驗證，透過 API 呼叫驗證回傳 HTTP 422，寫入 `tests/test_api.py`。
- 第 11 組另需在 `tests/test_api.py` 驗證 API 層回傳 HTTP 400 與正確的錯誤格式（`code`、`message`）。

| # | 產品 | 數量 | 急件 | 地區 | 預期總金額 | 預期交期 |
|---|---|---|---|---|---|---|
| 1 | 一般雙面板 | 600 | 是 | 台灣本島 | 132,480 | 5 |
| 2 | 高階多層板 | 1200 | 否 | 海外空運 | 510,000 | 11 |
| 3 | 一般雙面板 | 501 | 否 | 台灣本島 | 92,184 | 7 |
| 4 | 一般雙面板 | 499 | 否 | 台灣本島 | 99,800 | 6 |
| 5 | 一般雙面板 | 500 | 否 | 台灣本島 | 92,000 | 6 |
| 6 | 一般雙面板 | 999 | 否 | 台灣本島 | 183,816 | 7 |
| 7 | 一般雙面板 | 1000 | 否 | 台灣本島 | 170,000 | 7 |
| 8 | 一般雙面板 | 1001 | 否 | 台灣本島 | 170,170 | 8 |
| 9 | 軟硬結合板 | 1000 | 否 | 海外空運 | 722,500 | 10 |
| 10 | 高階多層板 | 1 | 是 | 台灣本島 | 600 | 4 |
| 11 | 軟硬結合板 | 任意 | 是 | 任意 | 拒絕：`RUSH_NOT_ALLOWED` | — |
| 12 | 任意 | 0、負數、小數 | — | — | 驗證失敗（422） | — |

另需 API 測試：建立後可查詢、狀態篩選正確、非法狀態轉換被拒。

---

## 10. Docker 與啟動

- `docker-compose.yml` 包含 `mysql`、`backend`、`frontend` 三個服務。
- MySQL：`mysql:8.0`，字元集 utf8mb4，加上 healthcheck；backend 等 MySQL 健康後才啟動，並自動執行 migration。
- 對外埠號：MySQL `3307`（避免與本機衝突）、backend `8000`、frontend `5173`。
- 連線資訊放 `.env`，提供 `.env.example`；不要把真實密碼寫死在程式碼中。
- 可選：啟動時塞入幾筆不同狀態的範例報價單，方便面試官直接看到列表與篩選效果。

---

## 11. 繳交文件

### README.md 需包含

1. 專案簡介與系統截圖（`docs/screenshots/`）；有操作錄影更佳
2. 技術架構與選型理由
3. 一鍵啟動：`docker compose up --build`，以及不用 Docker 的手動啟動步驟
4. 存取網址：前端、後端 Swagger（`http://localhost:8000/docs`）
5. 業務規則說明與**規格假設清單**（連結 `docs/assumptions.md`）
6. 執行測試的方法
7. 設計重點：計算邏輯單一來源、Decimal 金額計算、前後端雙重驗證、計算結果快照

### docs/ai-collaboration.md（作業繳交項目）

記錄如何拆解問題並引導 AI 設計，附上 1～2 個最關鍵的 Prompt。開發過程中若有值得記錄的 AI 協作節點（例如發現規格矛盾、修正 AI 的錯誤假設），請在此檔案追加紀錄。

---

## 12. 開發規範

- 程式碼命名使用英文；註解、錯誤訊息、UI 文字使用繁體中文。
- 計算邏輯修改時，必須同步更新測試。
- 每完成一個階段就確認測試通過，再進下一階段。
- 不要引入本文件未提及的大型套件；若需要，先說明理由。
- 不要自行新增 PDF 未定義的業務規則（例如客戶等級折扣、運費）。
- commit 訊息簡潔說明變更內容。

## 13. 開發順序

1. 後端骨架 + `enums.py` + `pricing.py` + `test_pricing.py`（先讓所有測試案例通過）
2. 資料表、migration、API（preview / create / list / get / status）+ API 測試
3. Docker Compose 串起 MySQL 與後端
4. 前端：報價表單 + 即時試算 + 阻擋提示
   - 開始寫前端前，先在本機啟動後端，執行 `openapi-typescript` 從 `http://localhost:8000/openapi.json` 產生型別檔，**提交至 `frontend/src/api/`**。如此 `docker compose up --build` 建置前端映像檔時，不需要後端容器先啟動也能編譯。
   - 在 `frontend/package.json` 加入 `gen:api` script 封裝上述指令；後端 schema 有變動時，重新執行並一併提交更新後的型別檔。
5. 前端：歷史列表 + 篩選 + 審核
6. 前端加入 Docker Compose，確認一鍵啟動
7. README、截圖、`docs/assumptions.md`、`docs/ai-collaboration.md`

## 14. 完成標準

- [x] `docker compose up --build` 一次啟動成功
- [x] 第 9 節所有測試案例通過
- [x] 軟硬結合板 + 急件在前端與後端都被擋下，並顯示原因
- [x] 即時試算顯示計算明細
- [x] 列表可依審核狀態篩選，可核准 / 退回
- [x] README、assumptions、ai-collaboration 文件完整
