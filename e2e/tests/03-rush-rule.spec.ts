/**
 * 4.3 急件規則 TC-25（API，MySQL 環境）、TC-26（前端禁急件）（前置：PC-U、PC-F）
 */
import { expect, test } from '@playwright/test';
import { BASE, api, total } from '../support/api';
import {
  LABEL, evidence, expectDetail, expectEmptyPreview, formItem, openForm, pick, qtyInput, rushSwitch, settle,
  submitBtn, trackApi,
} from '../support/ui';

const RUSH_MSG = '軟硬結合板因製程固定，不接受急件。';
const RUSH_BODY = { detail: { code: 'RUSH_NOT_ALLOWED', message: RUSH_MSG } };

test('TC-25 軟硬結合板 + 急件 → API 拒絕', async () => {
  await test.step('步驟 2、3：台灣／海外 × preview／create 皆 400 RUSH_NOT_ALLOWED', async () => {
    for (const region of ['TAIWAN', 'OVERSEAS_AIR']) {
      for (const p of ['/api/quotes/preview', '/api/quotes']) {
        const r = await api('POST', p, { ...BASE, product_type: 'RIGID_FLEX', delivery_region: region });
        expect(r.status, `${region} ${p}`).toBe(400);
        expect(r.json).toEqual(RUSH_BODY);
      }
    }
  });
  await test.step('步驟 4：軟硬結合板非急件 600 片 → 469,200 元、7 天', async () => {
    const r = await api('POST', '/api/quotes/preview', { ...BASE, product_type: 'RIGID_FLEX', is_rush: false });
    expect(r.status).toBe(200);
    expect([Number(r.json.total_amount), r.json.lead_time_days]).toEqual([469200, 7]);
  });
});

test('TC-26 前端即時顯示禁急件原因並停用送出', async ({ page }) => {
  const rushItem = formItem(page, LABEL.rush);
  const alert = page.locator('.ant-alert-error').filter({ hasText: '無法送出' });
  const net = trackApi(page);

  await openForm(page);
  await test.step('步驟 1：選軟硬結合板 → 警告色提示，仍可送出', async () => {
    await pick(page, LABEL.product, '軟硬結合板');
    await qtyInput(page).fill('100');
    await expectDetail(page, { 總金額: '85,000 元' });
    await expect(rushItem.locator('.ant-typography-warning')).toHaveText(RUSH_MSG);
    await expect(submitBtn(page)).toBeEnabled();
  });
  await test.step('步驟 2：打開急件 → 錯誤提示、無法送出、不發試算請求', async () => {
    net.reset();
    await rushSwitch(page).click();
    await settle();
    await expect(rushItem.locator('.ant-typography-danger')).toHaveText(RUSH_MSG);
    await expect(rushItem).toHaveClass(/ant-form-item-has-error/);
    await expect(alert).toHaveCount(1);
    await expect(submitBtn(page)).toBeDisabled();
    await expectEmptyPreview(page, '軟硬結合板不接受急件，請取消急件後再試算');
    expect(net.previews()).toHaveLength(0);
    await evidence(page, test.info(), 'TC-26-2-rigid-flex-rush-blocked');
  });
  await test.step('步驟 3：關閉急件 → 阻擋解除', async () => {
    await rushSwitch(page).click();
    await expectDetail(page, { 總金額: '85,000 元' });
    await expect(alert).toHaveCount(0);
    await expect(submitBtn(page)).toBeEnabled();
  });
  await test.step('步驟 4：一般雙面板 100 片 + 急件 → 無禁急件提示', async () => {
    await openForm(page);
    await pick(page, LABEL.product, '一般雙面板');
    await qtyInput(page).fill('100');
    await rushSwitch(page).click();
    await expectDetail(page, { 總金額: '24,000 元' });
    await expect(rushItem.locator('.ant-typography')).toHaveCount(0);
  });
  await test.step('步驟 5：急件維持開啟，改選軟硬結合板 → 阻擋效果全部出現', async () => {
    net.reset();
    await pick(page, LABEL.product, '軟硬結合板');
    await settle();
    await expect(rushItem.locator('.ant-typography-danger')).toHaveText(RUSH_MSG);
    await expect(alert).toHaveCount(1);
    await expect(submitBtn(page)).toBeDisabled();
    expect(net.previews()).toHaveLength(0);
  });
  await test.step('步驟 6：改回一般雙面板 → 阻擋解除', async () => {
    await pick(page, LABEL.product, '一般雙面板');
    await expectDetail(page, { 總金額: '24,000 元' });
    await expect(alert).toHaveCount(0);
    await expect(submitBtn(page)).toBeEnabled();
  });
  await test.step('步驟 7：從瀏覽器直接 POST 軟硬結合板 + 急件 → 400，筆數不變', async () => {
    const before = await total();
    const status = await page.evaluate(() =>
      fetch('/api/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customer_tier: 'REGULAR', product_type: 'RIGID_FLEX', quantity: 100, is_rush: true, delivery_region: 'TAIWAN' }),
      }).then((r) => r.status),
    );
    expect(status).toBe(400);
    expect(await total()).toBe(before);
  });
});
