/**
 * 4.5 歷史列表 TC-36、TC-37、TC-38 步驟 1，以及 BUG-001（前置：PC-S，開始前自動重置）
 * 執行順序：先做唯讀的 TC-37 步驟 1～3、TC-38 步驟 1，再做會新增資料的 TC-36，
 * 最後用 TC-36 新增後的 11 筆做 TC-37 步驟 4（需要第 2 頁）。
 */
import { expect, test } from '@playwright/test';
import { api } from '../support/api';
import { ensurePrecondition } from '../support/env';
import {
  LABEL, cellTexts, evidence, openForm, pick, qtyInput, quoteSuffixes, rowOf, rows, reloadList, segment, submitBtn,
  trackApi, waitTable,
} from '../support/ui';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  test.setTimeout(300_000);
  await ensurePrecondition('PC-S');
});

const totalText = (page: import('@playwright/test').Page) => page.locator('.ant-pagination-total-text');
const activePage = (page: import('@playwright/test').Page) => page.locator('.ant-pagination-item-active');

test('TC-37 依審核狀態篩選（步驟 1～3、5）', async ({ page }) => {
  const net = trackApi(page);
  await page.goto('/quotes');
  await waitTable(page);
  for (const [label, code, expected] of [
    ['已核准', 'APPROVED', ['0002', '0001']],
    ['已退回', 'REJECTED', ['0003']],
    ['待審核', 'PENDING', ['0006', '0005', '0004']],
  ] as const) {
    await test.step(`篩選「${label}」`, async () => {
      net.reset();
      await reloadList(page, () => segment(page, label).click());
      expect(await quoteSuffixes(page)).toEqual(expected);
      expect((await cellTexts(page)).every((c) => c[9] === label)).toBe(true);
      expect(net.calls.some((c) => c.path === '/api/quotes' && new URLSearchParams(c.search).get('status') === code)).toBe(true);
      if (code === 'APPROVED') await evidence(page, test.info(), 'TC-37-1-approved');
    });
  }
  await test.step('步驟 5：status=UNKNOWN → 422', async () => {
    expect((await api('GET', '/api/quotes?status=UNKNOWN')).status).toBe(422);
  });
});

test('TC-38 篩選「全部」（步驟 1）', async ({ page }) => {
  const net = trackApi(page);
  await page.goto('/quotes');
  await waitTable(page);
  await reloadList(page, () => segment(page, '待審核').click());
  net.reset();
  await reloadList(page, () => segment(page, '全部').click());
  expect(await quoteSuffixes(page)).toEqual(['0006', '0005', '0004', '0003', '0002', '0001']);
  expect(new Set((await cellTexts(page)).map((c) => c[9]))).toEqual(new Set(['待審核', '已核准', '已退回']));
  const listCall = net.calls.find((c) => c.path === '/api/quotes');
  expect(new URLSearchParams(listCall!.search).has('status')).toBe(false);
});

test('TC-36 歷史列表：欄位、排序、分頁、千分位', async ({ page }) => {
  await page.goto('/');
  await page.locator('.ant-menu').getByText('歷史報價').click();
  await waitTable(page);

  await test.step('步驟 1：由選單進入，表頭欄位', async () => {
    expect(new URL(page.url()).pathname).toBe('/quotes');
    const heads = (await page.locator('.ant-table-thead th').allInnerTexts()).map((s) => s.trim()).filter(Boolean);
    expect(heads).toEqual(['報價單號', '建立時間', '客戶等級', '產品類型', '數量', '急件', '交貨地區', '總金額', '交期天數', '審核狀態', '操作']);
  });
  await test.step('步驟 2：依建立時間倒序', async () => {
    expect(await quoteSuffixes(page)).toEqual(['0006', '0005', '0004', '0003', '0002', '0001']);
  });
  await test.step('步驟 3：顯示格式（千分位、天數、急件標籤、時間、中文標籤）', async () => {
    const cells = await cellTexts(page);
    const bySuffix = (s: string) => cells.find((c) => c[0].endsWith(s))!;
    expect(bySuffix('0001').slice(2, 10)).toEqual(['VIP', '高階多層板', '1,200', '否', '海外空運', '510,000', '11 天', '已核准']);
    expect(bySuffix('0002')[7]).toBe('132,480');
    expect(bySuffix('0003').slice(2, 10)).toEqual(['新客戶', '軟硬結合板', '1,000', '否', '海外空運', '722,500', '10 天', '已退回']);
    expect(cells.every((c) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(c[1]))).toBe(true);
    await expect(rowOf(page, '0002').locator('td').nth(5).locator('.ant-tag')).toHaveCount(1);
    await expect(rowOf(page, '0001').locator('td').nth(5).locator('.ant-tag')).toHaveCount(0);
  });
  await test.step('步驟 4：共 6 筆、每頁 10 筆', async () => {
    await expect(totalText(page)).toHaveText('共 6 筆');
    await expect(page.locator('.ant-pagination-options .ant-select-selection-item')).toHaveText(/^10/);
    await evidence(page, test.info(), 'TC-36-1-list');
  });
  await test.step('步驟 5：從新增報價頁建立 5 筆 → 共 11 筆、2 頁，第 2 頁只有 -0001', async () => {
    for (let i = 0; i < 5; i++) {
      await openForm(page);
      await pick(page, LABEL.product, '一般雙面板');
      await qtyInput(page).fill(String(100 + i));
      await expect(submitBtn(page)).toBeEnabled();
      await submitBtn(page).click();
      await expect(page.locator('.ant-result-title')).toHaveText(/報價單已建立/);
    }
    await page.locator('.ant-menu').getByText('歷史報價').click();
    await waitTable(page);
    await expect(totalText(page)).toHaveText('共 11 筆');
    await expect(page.locator('.ant-pagination-item')).toHaveCount(2);
    await reloadList(page, () => page.locator('.ant-pagination-item-2').click());
    expect(await quoteSuffixes(page)).toEqual(['0001']);
    await evidence(page, test.info(), 'TC-36-5-page2');
  });
  await test.step('步驟 6：每頁改 20 筆 → 回第 1 頁、顯示 11 筆', async () => {
    await page.locator('.ant-pagination-options .ant-select').click();
    await reloadList(page, () => page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '20' }).click());
    await expect(activePage(page)).toHaveText('1');
    await expect(rows(page)).toHaveCount(11);
  });
  await test.step('步驟 7：分頁參數超界 → 422', async () => {
    for (const q of ['page_size=0', 'page_size=101', 'page=0']) {
      expect((await api('GET', `/api/quotes?${q}`)).status, q).toBe(422);
    }
  });
});

test('TC-37 步驟 4：在第 2 頁切換篩選，頁碼回到 1', async ({ page }) => {
  await page.goto('/quotes');
  await waitTable(page);
  await reloadList(page, () => page.locator('.ant-pagination-item-2').click());
  await expect(activePage(page)).toHaveText('2');
  await reloadList(page, () => segment(page, '待審核').click());
  await expect(activePage(page)).toHaveText('1');
});

test('BUG-001 1366 寬度下「審核狀態」欄不應被「操作」欄遮住', async ({ page }) => {
  test.fail(true, 'BUG-001（輕微）尚未修正：修正後此測試會顯示「意外通過」，屆時移除 test.fail 並重測 TC-36、TC-44');
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/quotes');
  await waitTable(page);
  await evidence(page, test.info(), 'BUG-001-list-1366');
  const status = await page.locator('.ant-table-thead th').filter({ hasText: '審核狀' }).first().boundingBox();
  const action = await page.locator('.ant-table-thead th').filter({ hasText: '操作' }).first().boundingBox();
  expect(status!.x + status!.width, '「審核狀態」右緣應不超過「操作」左緣').toBeLessThanOrEqual(action!.x + 1);
});
