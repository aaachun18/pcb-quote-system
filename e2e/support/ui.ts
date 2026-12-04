import { expect, type Page, type TestInfo } from '@playwright/test';

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 即時試算 debounce 約 300ms，等這段時間再判斷「有沒有發出請求」 */
export const settle = () => sleep(800);

export interface ApiCall {
  method: string;
  path: string;
  search: string;
  body: string | null;
  t: number;
}

/** 記錄頁面發出的 /api 請求（對應規格書中「DevTools Network」的檢查點） */
export function trackApi(page: Page) {
  const calls: ApiCall[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith('/api/')) {
      calls.push({ method: r.method(), path: u.pathname, search: u.search, body: r.postData(), t: Date.now() });
    }
  });
  return {
    calls,
    reset: () => calls.splice(0),
    count: (method: string, p: string) => calls.filter((c) => c.method === method && c.path === p).length,
    previews: () => calls.filter((c) => c.method === 'POST' && c.path === '/api/quotes/preview'),
  };
}

/** 附上截圖作為測試證據（顯示在 HTML 報告） */
export async function evidence(page: Page, testInfo: TestInfo, name: string) {
  await testInfo.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
}

// ---------- 新增報價頁 ----------

export const LABEL = {
  tier: '客戶等級',
  product: '產品類型',
  qty: '數量（片）',
  rush: '急件（加收 20%，交期減 2 天）',
  region: '交貨地區',
} as const;

export const formItem = (page: Page, label: string) =>
  page.locator('.ant-form-item').filter({ has: page.locator(`label:text-is("${label}")`) });

export const qtyInput = (page: Page) => formItem(page, LABEL.qty).locator('input');
export const rushSwitch = (page: Page) => formItem(page, LABEL.rush).locator('button[role=switch]');
export const submitBtn = (page: Page) => page.locator('button[type=submit]');
export const previewCard = (page: Page) => page.locator('.ant-card').filter({ hasText: '即時試算' });

export async function errorOf(page: Page, label: string): Promise<string> {
  return (await formItem(page, label).locator('.ant-form-item-explain-error').allInnerTexts()).join('|');
}

/** 開啟新增報價頁（PC-F：表單初始狀態） */
export async function openForm(page: Page) {
  await page.goto('/');
  await expect(page.locator(`label:text-is("${LABEL.product}")`)).toBeVisible();
  await page.waitForLoadState('networkidle');
}

export async function pick(page: Page, label: string, option: string) {
  await formItem(page, label).locator('.ant-select').click();
  await page.locator(`.ant-select-dropdown:visible .ant-select-item-option[title="${option}"]`).click();
}

/** 展開下拉選單並確認選項依序相符（自動重試，避開展開動畫期間的讀取） */
export async function expectDropdownOptions(page: Page, label: string, expected: string[]) {
  await formItem(page, label).locator('.ant-select').click();
  await expect(page.locator('.ant-select-dropdown:visible .ant-select-item-option')).toHaveText(expected);
  await page.keyboard.press('Escape');
}

/**
 * 讀取即時試算的 7 項明細；未試算時回傳 { empty: 提示文字 }，載入中回傳 { loading: 'true' }。
 * 在同一次 DOM 讀取中完成，避免「先查有沒有元素、再讀文字」之間畫面剛好更新造成卡住。
 */
export async function readDetail(page: Page): Promise<Record<string, string>> {
  return previewCard(page).evaluate((card) => {
    if (card.querySelector('.ant-spin-spinning')) return { loading: 'true' };
    const empty = card.querySelector('.ant-empty-description') as HTMLElement | null;
    if (empty) return { empty: empty.innerText.trim() };
    const out: Record<string, string> = {};
    const labels = card.querySelectorAll<HTMLElement>('.ant-descriptions-item-label');
    const values = card.querySelectorAll<HTMLElement>('.ant-descriptions-item-content');
    labels.forEach((l, i) => (out[l.innerText.trim()] = values[i].innerText.replace(/\s+/g, ' ').trim()));
    return out;
  });
}

/** 等待即時試算結果符合預期（處理 debounce 與請求時間） */
export async function expectDetail(page: Page, expected: Record<string, string>) {
  await expect
    .poll(async () => {
      const d = await readDetail(page);
      return Object.fromEntries(Object.keys(expected).map((k) => [k, d[k]]));
    })
    .toEqual(expected);
}

export async function expectEmptyPreview(page: Page, text: string) {
  await expect(previewCard(page).locator('.ant-empty-description')).toHaveText(text);
}

// ---------- 歷史報價頁 ----------

export const rows = (page: Page) => page.locator('.ant-table-tbody tr.ant-table-row');
export const rowOf = (page: Page, suffix: string) => rows(page).filter({ hasText: `-${suffix}` });
export const segment = (page: Page, text: string) => page.locator('.ant-segmented-item').filter({ hasText: text });

export async function waitTable(page: Page) {
  await page.waitForLoadState('networkidle');
  await expect(page.locator('.ant-table-tbody')).toBeVisible();
  await expect(page.locator('.ant-table .ant-spin-spinning')).toHaveCount(0);
}

/**
 * 執行會重新查詢列表的操作（篩選、換頁、改每頁筆數），等到 GET /api/quotes 回應並畫面更新後才返回。
 * 只等 networkidle 不夠：點擊後請求可能還沒發出，就會讀到舊的列表。
 */
export async function reloadList(page: Page, action: () => Promise<unknown>) {
  const response = page.waitForResponse(
    (r) => new URL(r.url()).pathname === '/api/quotes' && r.request().method() === 'GET',
  );
  await action();
  await response;
  await waitTable(page);
}

/** 每列各欄文字（已 trim） */
export async function cellTexts(page: Page): Promise<string[][]> {
  return rows(page).evaluateAll((trs) =>
    trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => (td as HTMLElement).innerText.trim())),
  );
}

/** 每列單號末 4 碼 */
export async function quoteSuffixes(page: Page): Promise<string[]> {
  return (await cellTexts(page)).map((c) => c[0].slice(-4));
}

export const reviewButton = (page: Page, suffix: string, action: '核准' | '退回') =>
  rowOf(page, suffix)
    .locator('button')
    .filter({ hasText: new RegExp(action.split('').join('\\s*')) });
