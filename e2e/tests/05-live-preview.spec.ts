/**
 * 4.5 即時試算 TC-35（前置：PC-U、PC-F）
 */
import { expect, test } from '@playwright/test';
import { total } from '../support/api';
import { LABEL, evidence, expectDetail, openForm, pick, qtyInput, settle, trackApi } from '../support/ui';

test('TC-35 即時試算：debounce、計算明細、不寫入 DB', async ({ page }) => {
  const before = await total();
  await openForm(page);
  await pick(page, LABEL.product, '一般雙面板');
  const net = trackApi(page);

  await test.step('步驟 1：輸入 499 → 約 300ms 後發出 1 筆 preview，顯示 7 項明細', async () => {
    await qtyInput(page).pressSequentially('499');
    const lastKey = Date.now();
    await expectDetail(page, {
      基礎單價: '200 元/片', 數量折扣: '無折扣（× 1）', 折扣後單價: '200 元/片', 小計: '99,800 元',
      '急件加價（20%）': '0 元', 總金額: '99,800 元', 預計交期: '6 天',
    });
    await settle();
    const p = net.previews();
    expect(p).toHaveLength(1);
    const delay = p[0].t - lastKey;
    test.info().annotations.push({ type: 'debounce', description: `最後一鍵後 ${delay} ms 發出 preview` });
    expect(delay).toBeGreaterThanOrEqual(250);
    expect(delay).toBeLessThan(1000);
    await evidence(page, test.info(), 'TC-35-1-preview-499');
  });
  await test.step('步驟 2：改為 500 → 1 筆新請求，92 折、184 元/片', async () => {
    net.reset();
    await qtyInput(page).fill('500');
    await expectDetail(page, { 數量折扣: '92 折（× 0.92）', 折扣後單價: '184 元/片', 總金額: '92,000 元' });
    await settle();
    expect(net.previews()).toHaveLength(1);
  });
  await test.step('步驟 3：每鍵間隔 80ms 連打 1200 → 只發出 1 筆', async () => {
    await qtyInput(page).fill('');
    await settle();
    net.reset();
    await qtyInput(page).pressSequentially('1200', { delay: 80 });
    await expectDetail(page, { 數量折扣: '85 折（× 0.85）', 總金額: '204,000 元', 預計交期: '8 天' });
    await settle();
    expect(net.previews()).toHaveLength(1);
  });
  await test.step('步驟 4：試算不寫入 DB', async () => {
    expect(await total()).toBe(before);
  });
  await test.step('步驟 5：payload 只有 5 個輸入欄位', async () => {
    const keys = Object.keys(JSON.parse(net.previews()[0].body!)).sort();
    expect(keys).toEqual(['customer_tier', 'delivery_region', 'is_rush', 'product_type', 'quantity']);
  });
});
