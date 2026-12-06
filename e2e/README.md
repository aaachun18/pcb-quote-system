# 系統測試腳本（e2e）

依 [`docs/測試案例設計規格書.md`](../docs/測試案例設計規格書.md) 的步驟，用 Playwright 自動操作瀏覽器、呼叫 API、查 MySQL，涵蓋全部需要「手動」的 UI 與 MySQL 檢查點。後端計算規則的單元／整合測試仍是 `backend/tests/`（pytest）。

| 項目 | 數量 |
|---|---|
| 測試 | 50 個（含 BUG-001 回歸檢查） |
| 涵蓋 TC | TC-01～TC-44 中所有含 UI 或 MySQL 檢查點的案例 |
| 執行時間 | 約 4～5 分鐘（其中約 2 分鐘是重置資料庫） |

## 1. 事前準備

| 需要 | 版本 |
|---|---|
| Docker Desktop | 有 `docker compose` 指令 |
| Node.js | 20 以上 |

```bash
# 1. 啟動測試環境（專案根目錄；與開發環境隔離，埠號 13307／18000／15173）
docker compose -p pcb-quote-test --env-file .env.test up -d --build --wait

# 2. 安裝測試套件與瀏覽器（只需第一次）
cd e2e
npm install
npx playwright install chromium     # 已安裝 Google Chrome 的話可略過，改設 E2E_BROWSER_CHANNEL=chrome
```

環境細節見 [`docs/測試環境設定文件.md`](../docs/測試環境設定文件.md)。

## 2. 執行

```bash
cd e2e
npm test                              # 全部
npx playwright test tests/02-pricing-ui.spec.ts   # 單一檔案
npx playwright test -g "TC-26"        # 依名稱篩選
npm run test:headed                   # 開啟瀏覽器視窗觀看操作過程
npm run report                        # 開啟 HTML 報告（含每個步驟、證據截圖；失敗時附 trace）
npm run screenshots                   # 重新產生 README 系統截圖（docs/screenshots/*.png，會先重置為 PC-S）
```

> **注意：會清空測試資料庫。** 規格書的前置條件 PC-S（6 筆範例資料）、PC-E（空資料庫）需要乾淨的資料，所以 `07`、`08`、`09` 開頭的檔案執行前會自動 `docker compose -p pcb-quote-test down -v` 再重新啟動；全部結束後還原為 PC-S。
> 只會對測試環境 `pcb-quote-test` 動作，若把專案名稱設為開發環境 `pcb-quote` 會直接拒絕執行。

### 環境變數

| 變數 | 預設 | 用途 |
|---|---|---|
| `E2E_RESET` | `1` | 設 `0` 不自動重置，改為檢查目前資料是否符合前置條件；不符合就失敗並提示手動重置 |
| `E2E_BROWSER_CHANNEL` | （空，使用 Playwright 內建 Chromium） | 設 `chrome` 改用本機 Google Chrome |
| `E2E_COMPOSE_PROJECT` | `pcb-quote-test` | compose 專案名稱 |
| `E2E_ENV_FILE` | `.env.test` | compose 設定檔（相對專案根目錄），埠號與資料庫帳密從這裡讀 |
| `E2E_BASE_URL` | `http://localhost:<FRONTEND_PORT>` | 前端網址 |
| `E2E_API_URL` | `http://localhost:<BACKEND_PORT>` | 後端網址 |

PowerShell 設定方式：`$env:E2E_BROWSER_CHANNEL='chrome'; npm test`；Git Bash：`E2E_BROWSER_CHANNEL=chrome npm test`。

## 3. 檔案與 TC 對照

檔案依編號順序單執行緒執行（測試會改變資料，不能平行）。

| 檔案 | 前置條件 | 涵蓋 |
|---|---|---|
| `01-input-validation.spec.ts` | PC-U、PC-F | TC-01～TC-10（API 422＋前端提示）；BUG-002、BUG-003 回歸與修正副作用檢查 |
| `02-pricing-ui.spec.ts` | PC-U、PC-F | TC-11～TC-24、TC-27～TC-31：畫面 7 項計算明細 |
| `03-rush-rule.spec.ts` | PC-U、PC-F | TC-25（API）、TC-26（前端禁急件） |
| `04-database.spec.ts` | PC-U | TC-32～TC-34：API＋MySQL 查詢（DECIMAL 精度、欄位型別、UTF-8 備註） |
| `05-live-preview.spec.ts` | PC-U、PC-F | TC-35：debounce 時間與請求次數、明細、不寫入 DB |
| `06-review-api.spec.ts` | PC-U | TC-39～TC-43；含規格書 F-05 的 `REJECTED → REJECTED／PENDING` |
| `07-history-list.spec.ts` | **PC-S**（自動重置） | TC-36、TC-37、TC-38 步驟 1；BUG-001 |
| `08-review-ui.spec.ts` | **PC-S**（自動重置） | TC-44（含兩個分頁同時審核） |
| `09-empty-state.spec.ts` | **PC-E**（自動重置） | TC-38 步驟 2～3 |

每個測試以 `test.step('步驟 n：…')` 對應規格書的步驟編號，失敗時報告會直接指出是哪個 TC 的哪一步。

### 回歸檢查：BUG-001

`07-history-list.spec.ts` 的 BUG-001 測試在 1366 寬度下檢查「審核狀態」欄不被固定的「操作」欄遮住。BUG-001 已修正（`scroll.x` 改為各欄寬總和），此測試改為一般回歸測試；若之後新增欄位或加寬欄位使總和超過約 1250 px，它會失敗。

## 4. 結果判讀

- 全部通過：`50 passed`。
- 失敗：看 `npm run report`，每個失敗附截圖、`error-context.md` 與 trace（`npx playwright show-trace <trace.zip>` 可逐步重播 DOM 與網路請求）。
- 判斷是產品缺陷還是腳本問題後，依 [`docs/測試計畫書.md`](../docs/測試計畫書.md) 第 10 節登記缺陷。

## 5. 修改或新增案例

- 共用操作在 `support/ui.ts`（表單、列表、網路請求記錄）、`support/api.ts`（API 與 `BASE`）、`support/env.ts`（環境設定、重置、SQL）。
- 預期值以 RTM 第 4 節為準；RTM 或規格書改了，腳本要一起改。
- 讀取畫面狀態時避免「先 `count()` 再 `innerText()`」：畫面可能在兩次呼叫之間更新，請用 `expect(...)` 的自動等待，或像 `readDetail()` 一樣在一次 `evaluate` 中讀完。
- 會重新查詢列表的操作（篩選、換頁、改每頁筆數）請包在 `reloadList(page, () => ...)` 裡，它會等 `GET /api/quotes` 回應後才返回；只等 `networkidle` 可能讀到舊列表。
- `npm run typecheck` 檢查型別。
