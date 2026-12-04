/**
 * 產生 README 使用的系統截圖，輸出到 docs/screenshots/。
 * 不是測試案例；畫面內容仍以 expect 確認，避免拍到載入中或錯誤的畫面。
 */
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { ROOT, ensurePrecondition } from '../support/env';
import {
  LABEL, expectDetail, expectEmptyPreview, openForm, pick, qtyInput, reviewButton, rushSwitch, waitTable,
} from '../support/ui';

const OUT = path.join(ROOT, 'docs', 'screenshots');
/** 截圖前先移開滑鼠並等 antd 動畫（開關、Modal）結束，避免拍到過渡中的畫面 */
async function shot(page: Page, name: string) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
}

test.beforeAll(async () => {
  await ensurePrecondition('PC-S');
});

test('新增報價與即時試算', async ({ page }) => {
  await openForm(page);
  await pick(page, LABEL.product, '一般雙面板');
  await qtyInput(page).fill('600');
  await rushSwitch(page).click();
  await expectDetail(page, { 總金額: '132,480 元', 預計交期: '5 天' });
  await shot(page, 'quote-form');
});

test('軟硬結合板急件阻擋', async ({ page }) => {
  await openForm(page);
  await pick(page, LABEL.product, '軟硬結合板');
  await qtyInput(page).fill('1000');
  await rushSwitch(page).click();
  await expectEmptyPreview(page, '軟硬結合板不接受急件，請取消急件後再試算');
  await expect(page.locator('button[type=submit]')).toBeDisabled();
  await shot(page, 'rush-blocked');
});

test('歷史報價列表', async ({ page }) => {
  await page.goto('/quotes');
  await waitTable(page);
  await expect(page.locator('.ant-table-tbody tr.ant-table-row')).toHaveCount(6);
  await shot(page, 'quote-list');
});

test('審核視窗', async ({ page }) => {
  await page.goto('/quotes');
  await waitTable(page);
  await reviewButton(page, '0005', '核准').click();
  const modal = page.locator('.ant-modal:visible');
  await modal.locator('textarea').fill('急件已確認，可排產');
  await expect(modal.locator('.ant-input-data-count')).toHaveText(/^9 \/ 255$/);
  await shot(page, 'review-modal');
});
