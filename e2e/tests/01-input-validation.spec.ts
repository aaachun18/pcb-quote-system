/**
 * 4.1 輸入驗證 TC-01～TC-10（前置：PC-U、PC-F，不限資料）
 * 每個 TC 同時驗證 API（422、筆數不變）與前端（提示、停用送出、不發請求）兩層。
 */
import { expect, test } from '@playwright/test';
import { BASE, api, total, without } from '../support/api';
import {
  LABEL, expectDropdownOptions, errorOf, evidence, expectDetail, expectEmptyPreview, formItem, openForm, pick,
  qtyInput, settle, submitBtn, trackApi,
} from '../support/ui';

const STATUS_422 = (r: { status: number }) => r.status;

test('TC-01 客戶等級三種有效值皆可選取並存入', async ({ page }) => {
  await test.step('步驟 1：GET /api/options 的客戶等級標籤', async () => {
    const { json } = await api('GET', '/api/options');
    expect(json.customer_tiers.map((o: { value: string; label: string }) => [o.value, o.label])).toEqual([
      ['VIP', 'VIP'], ['REGULAR', '一般'], ['NEW', '新客戶'],
    ]);
  });
  await openForm(page);
  await test.step('步驟 2：下拉選單選項', async () => {
    await expectDropdownOptions(page, LABEL.tier, ['VIP', '一般', '新客戶']);
  });
  await test.step('步驟 3：切換客戶等級，金額不變', async () => {
    await pick(page, LABEL.product, '一般雙面板');
    await qtyInput(page).fill('100');
    for (const tier of ['VIP', '一般', '新客戶']) {
      await pick(page, LABEL.tier, tier);
      await expectDetail(page, { 總金額: '20,000 元' });
    }
  });
  await test.step('步驟 4：以「新客戶」送出，API 與列表皆為新客戶', async () => {
    await submitBtn(page).click();
    const title = page.locator('.ant-result-title');
    await expect(title).toHaveText(/^報價單已建立：Q-\d{8}-\d{4,}$/);
    const quoteNo = (await title.innerText()).split('：')[1];
    const id = Number(quoteNo.split('-')[2]);
    expect((await api('GET', `/api/quotes/${id}`)).json.customer_tier).toBe('NEW');
    await page.goto('/quotes');
    await expect(page.locator('.ant-table-tbody tr.ant-table-row').filter({ hasText: quoteNo }).locator('td').nth(2)).toHaveText('新客戶');
  });
});

for (const [tc, field, bad, label] of [
  ['TC-02', 'customer_tier', 'GOLD', LABEL.tier],
  ['TC-10', 'delivery_region', 'MARS', LABEL.region],
] as const) {
  test(`${tc} ${label}未填或不存在 → 阻擋`, async ({ page }) => {
    await test.step('API：缺欄位或不存在的代碼，preview 與 create 皆 422，筆數不變', async () => {
      const before = await total();
      const statuses = [
        await api('POST', '/api/quotes/preview', without(BASE, field)),
        await api('POST', '/api/quotes', without(BASE, field)),
        await api('POST', '/api/quotes/preview', { ...BASE, [field]: bad }),
        await api('POST', '/api/quotes', { ...BASE, [field]: bad }),
      ].map(STATUS_422);
      expect(statuses).toEqual([422, 422, 422, 422]);
      expect(await total()).toBe(before);
    });
    await test.step('前端：有預設值且無清除圖示，無法造成「未填」（規格書 F-01，檢查點不適用）', async () => {
      test.info().annotations.push({ type: 'F-01', description: `${label}前端檢查點不適用` });
      await openForm(page);
      const item = formItem(page, label);
      await item.locator('.ant-select').hover();
      await expect(item.locator('.ant-select-selection-item')).toHaveText(field === 'customer_tier' ? '一般' : '台灣本島');
      await expect(item.locator('.ant-select-clear')).toHaveCount(0);
    });
  });
}

test('TC-03 產品類型三種有效值皆可選取，顯示 PDF 原文', async ({ page }) => {
  await test.step('步驟 1：options 標籤與 rush_allowed', async () => {
    const { json } = await api('GET', '/api/options');
    expect(json.product_types.map((o: { label: string; rush_allowed: boolean }) => [o.label, o.rush_allowed])).toEqual([
      ['高階多層板', true], ['一般雙面板', true], ['軟硬結合板', false],
    ]);
  });
  await openForm(page);
  await test.step('步驟 2：下拉選單選項', async () => {
    await expectDropdownOptions(page, LABEL.product, ['高階多層板', '一般雙面板', '軟硬結合板']);
  });
  await test.step('步驟 3：100 片時的基礎單價', async () => {
    await qtyInput(page).fill('100');
    for (const [p, price] of [['高階多層板', '500 元/片'], ['一般雙面板', '200 元/片'], ['軟硬結合板', '850 元/片']]) {
      await pick(page, LABEL.product, p);
      await expectDetail(page, { 基礎單價: price });
    }
  });
});

test('TC-04 產品類型未填或不存在 → 阻擋（BUG-003 回歸）', async ({ page }) => {
  await test.step('步驟 1、2：API 缺 product_type 或 UNKNOWN → 422，筆數不變', async () => {
    const before = await total();
    const statuses = [
      await api('POST', '/api/quotes/preview', without(BASE, 'product_type')),
      await api('POST', '/api/quotes', without(BASE, 'product_type')),
      await api('POST', '/api/quotes/preview', { ...BASE, product_type: 'UNKNOWN' }),
      await api('POST', '/api/quotes', { ...BASE, product_type: 'UNKNOWN' }),
    ].map(STATUS_422);
    expect(statuses).toEqual([422, 422, 422, 422]);
    expect(await total()).toBe(before);
  });
  await openForm(page);
  const net = trackApi(page);
  await test.step('步驟 3：不選產品、數量 100 → 送出鈕停用、不試算', async () => {
    await qtyInput(page).fill('100');
    await settle();
    await expect(submitBtn(page)).toBeDisabled();
    await expectEmptyPreview(page, '請完成左側欄位，系統將自動試算');
    expect(net.previews()).toHaveLength(0);
  });
  await test.step('步驟 4：在數量欄按 Enter → 顯示「請選擇產品類型」且不送出', async () => {
    await qtyInput(page).press('Enter');
    await expect.poll(() => errorOf(page, LABEL.product)).toBe('請選擇產品類型');
    expect(net.count('POST', '/api/quotes')).toBe(0);
    await evidence(page, test.info(), 'TC-04-4-enter-no-product');
  });
});

for (const [tc, value] of [['TC-05', '0'], ['TC-06', '-10'], ['TC-07', '1.5']] as const) {
  test(`${tc} 數量 = ${value} → 阻擋`, async ({ page }) => {
    await test.step('步驟 1：API preview／create 皆 422，筆數不變', async () => {
      const before = await total();
      const statuses = [
        await api('POST', '/api/quotes/preview', { ...BASE, quantity: Number(value) }),
        await api('POST', '/api/quotes', { ...BASE, quantity: Number(value) }),
      ].map(STATUS_422);
      expect(statuses).toEqual([422, 422]);
      expect(await total()).toBe(before);
    });
    await test.step('步驟 2：前端即時提示、停用送出、不發試算請求', async () => {
      await openForm(page);
      await pick(page, LABEL.product, '一般雙面板');
      const net = trackApi(page);
      await qtyInput(page).fill(value);
      await settle();
      expect(await errorOf(page, LABEL.qty)).toBe('數量必須為正整數（≥ 1）');
      await expect(submitBtn(page)).toBeDisabled();
      expect(net.previews()).toHaveLength(0);
    });
  });
}

test('TC-08 數量 = 文字、空白、數字字串、布林 → 阻擋（BUG-002 回歸）', async ({ page }) => {
  await test.step('步驟 1：API 10 個請求皆 422，筆數不變', async () => {
    const before = await total();
    const statuses: number[] = [];
    for (const q of ['abc', null, '100', true]) {
      statuses.push((await api('POST', '/api/quotes/preview', { ...BASE, quantity: q })).status);
      statuses.push((await api('POST', '/api/quotes', { ...BASE, quantity: q })).status);
    }
    statuses.push((await api('POST', '/api/quotes/preview', without(BASE, 'quantity'))).status);
    statuses.push((await api('POST', '/api/quotes', without(BASE, 'quantity'))).status);
    expect(statuses).toEqual(Array(10).fill(422));
    expect(await total()).toBe(before);
  });
  await test.step('步驟 2：輸入 abc 後離開 → 清空並顯示「請輸入數量」', async () => {
    await openForm(page);
    await pick(page, LABEL.product, '一般雙面板');
    await qtyInput(page).pressSequentially('abc');
    await formItem(page, LABEL.tier).locator('.ant-select').click();
    await page.keyboard.press('Escape');
    await expect(qtyInput(page)).toHaveValue('');
    await expect.poll(() => errorOf(page, LABEL.qty)).toBe('請輸入數量');
    await expect(submitBtn(page)).toBeDisabled();
    await evidence(page, test.info(), 'TC-08-2-abc-blur');
  });
  await test.step('步驟 3：輸入 100 後清空 → 顯示「請輸入數量」、試算回到提示', async () => {
    await openForm(page);
    await pick(page, LABEL.product, '一般雙面板');
    await qtyInput(page).fill('100');
    await expectDetail(page, { 總金額: '20,000 元' });
    await qtyInput(page).fill('');
    await expect.poll(() => errorOf(page, LABEL.qty)).toBe('請輸入數量');
    await expectEmptyPreview(page, '請完成左側欄位，系統將自動試算');
    await expect(submitBtn(page)).toBeDisabled();
  });
});

test('TC-09 數量 = 1（最小合法值）→ 接受', async ({ page }) => {
  await openForm(page);
  await test.step('步驟 1：無錯誤、試算 200 元 6 天、可送出', async () => {
    await pick(page, LABEL.product, '一般雙面板');
    await qtyInput(page).fill('1');
    await expectDetail(page, { 總金額: '200 元', 預計交期: '6 天' });
    expect(await errorOf(page, LABEL.qty)).toBe('');
    await expect(submitBtn(page)).toBeEnabled();
  });
  await test.step('步驟 2：送出 → 報價單已建立', async () => {
    await submitBtn(page).click();
    await expect(page.locator('.ant-result-title')).toHaveText(/^報價單已建立：Q-\d{8}-\d{4,}$/);
  });
});

test.describe('BUG-002／BUG-003 修正的副作用檢查', () => {
  test('合法表單在數量欄按 Enter 仍會送出', async ({ page }) => {
    await openForm(page);
    const net = trackApi(page);
    await pick(page, LABEL.product, '一般雙面板');
    await qtyInput(page).fill('100');
    await expectDetail(page, { 總金額: '20,000 元' });
    await qtyInput(page).press('Enter');
    await expect(page.locator('.ant-result-title')).toHaveText(/報價單已建立/);
    expect(net.count('POST', '/api/quotes')).toBe(1);
  });

  test('在下拉選單用 Enter 選取選項，不觸發全表單驗證', async ({ page }) => {
    await openForm(page);
    await formItem(page, LABEL.product).locator('.ant-select').click();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await settle();
    await expect(page.locator('.ant-form-item-explain-error')).toHaveCount(0);
  });
});
