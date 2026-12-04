/**
 * 4.5 TC-38 步驟 2～3：空狀態（前置：PC-E，開始前自動重置為空資料庫）
 * 這是最後一個檔案；全部結束後 global-teardown 會把環境還原為 PC-S。
 */
import { expect, test } from '@playwright/test';
import { ensurePrecondition } from '../support/env';
import { LABEL, evidence, openForm, pick, qtyInput, quoteSuffixes, rows, reloadList, segment, submitBtn, waitTable } from '../support/ui';

test.beforeAll(async () => {
  test.setTimeout(300_000);
  await ensurePrecondition('PC-E');
});

test('TC-38 空狀態（步驟 2、3）', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));

  await test.step('步驟 2：空資料庫 → 空狀態圖示與「無此資料」，不顯示分頁區（TCS-ERR-01）', async () => {
    await page.goto('/quotes');
    await waitTable(page);
    await expect(page.locator('.ant-empty-description')).toHaveText('無此資料');
    await expect(page.locator('.ant-pagination')).toHaveCount(0);
    await expect(page.locator('.ant-message-notice')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
    await evidence(page, test.info(), 'TC-38-2-empty');
  });
  await test.step('步驟 3：新增 1 筆 → 「已核准」仍為空、「待審核」顯示該筆', async () => {
    await openForm(page);
    await pick(page, LABEL.product, '一般雙面板');
    await qtyInput(page).fill('100');
    await expect(submitBtn(page)).toBeEnabled();
    await submitBtn(page).click();
    await expect(page.locator('.ant-result-title')).toHaveText(/^報價單已建立：Q-\d{8}-0001$/);
    await page.goto('/quotes');
    await waitTable(page);
    await reloadList(page, () => segment(page, '已核准').click());
    await expect(rows(page)).toHaveCount(0);
    await expect(page.locator('.ant-empty-description')).toHaveText('無此資料');
    await reloadList(page, () => segment(page, '待審核').click());
    expect(await quoteSuffixes(page)).toEqual(['0001']);
  });
});
