/**
 * 4.2～4.4 計算規則的 UI 抽驗 TC-11～TC-24、TC-27～TC-31（前置：PC-U、PC-F）
 * 計算正確性以 pytest 為主；這裡確認畫面顯示的 7 項明細與規格書預期值一致。
 */
import { expect, test } from '@playwright/test';
import { LABEL, evidence, expectDetail, openForm, pick, qtyInput, rushSwitch } from '../support/ui';

type Row = [tc: string, product: string, qty: number, rush: boolean, region: string,
  base: string, discount: string, unit: string, subtotal: string, surcharge: string, totalAmount: string, days: number];

const NONE = '無折扣（× 1）';
const D92 = '92 折（× 0.92）';
const D85 = '85 折（× 0.85）';
const TW = '台灣本島';
const OS = '海外空運';

// 預期值：RTM 第 4 節、測試執行紀錄 5.2（客戶等級＝一般）
const CASES: Row[] = [
  ['TC-11', '高階多層板', 100, false, TW, '500', NONE, '500', '50,000', '0', '50,000', 6],
  ['TC-12', '一般雙面板', 100, false, TW, '200', NONE, '200', '20,000', '0', '20,000', 6],
  ['TC-13', '軟硬結合板', 100, false, TW, '850', NONE, '850', '85,000', '0', '85,000', 6],
  ['TC-14', '一般雙面板', 499, false, TW, '200', NONE, '200', '99,800', '0', '99,800', 6],
  ['TC-15', '一般雙面板', 500, false, TW, '200', D92, '184', '92,000', '0', '92,000', 6],
  ['TC-16', '一般雙面板', 501, false, TW, '200', D92, '184', '92,184', '0', '92,184', 7],
  ['TC-17', '一般雙面板', 999, false, TW, '200', D92, '184', '183,816', '0', '183,816', 7],
  ['TC-18', '一般雙面板', 1000, false, TW, '200', D85, '170', '170,000', '0', '170,000', 7],
  ['TC-19', '一般雙面板', 1001, false, TW, '200', D85, '170', '170,170', '0', '170,170', 8],
  ['TC-20', '高階多層板', 600, false, TW, '500', D92, '460', '276,000', '0', '276,000', 7],
  ['TC-21', '軟硬結合板', 1001, false, TW, '850', D85, '722.5', '723,222.5', '0', '723,223', 8],
  ['TC-22', '一般雙面板', 600, true, TW, '200', D92, '184', '110,400', '22,080', '132,480', 5],
  ['TC-23', '高階多層板', 1, true, TW, '500', NONE, '500', '500', '100', '600', 4],
  ['TC-24', '高階多層板', 100, true, TW, '500', NONE, '500', '50,000', '10,000', '60,000', 4],
  ['TC-27', '一般雙面板', 1, false, TW, '200', NONE, '200', '200', '0', '200', 6],
  ['TC-28', '高階多層板', 1200, false, OS, '500', D85, '425', '510,000', '0', '510,000', 11],
  ['TC-29', '軟硬結合板', 1000, false, OS, '850', D85, '722.5', '722,500', '0', '722,500', 10],
  ['TC-31', '高階多層板', 1200, true, OS, '500', D85, '425', '510,000', '102,000', '612,000', 9],
];

for (const [tc, product, qty, rush, region, base, discount, unit, subtotal, surcharge, totalAmount, days] of CASES) {
  test(`${tc} ${product} ${qty} 片${rush ? ' 急件' : ''} ${region}`, async ({ page }) => {
    await openForm(page);
    await pick(page, LABEL.product, product);
    await qtyInput(page).fill(String(qty));
    if (rush) await rushSwitch(page).click();
    if (region !== TW) await pick(page, LABEL.region, region);
    await expectDetail(page, {
      基礎單價: `${base} 元/片`,
      數量折扣: discount,
      折扣後單價: `${unit} 元/片`,
      小計: `${subtotal} 元`,
      '急件加價（20%）': `${surcharge} 元`,
      總金額: `${totalAmount} 元`,
      預計交期: `${days} 天`,
    });
    if (tc === 'TC-21') await evidence(page, test.info(), 'TC-21-ui-round-half-up');
  });
}

test('TC-22 急件由否切換為是，金額與交期即時更新', async ({ page }) => {
  await openForm(page);
  await pick(page, LABEL.product, '一般雙面板');
  await qtyInput(page).fill('600');
  await expectDetail(page, { '急件加價（20%）': '0 元', 總金額: '110,400 元', 預計交期: '7 天' });
  await rushSwitch(page).click();
  await expectDetail(page, { '急件加價（20%）': '22,080 元', 總金額: '132,480 元', 預計交期: '5 天' });
  await evidence(page, test.info(), 'TC-22-ui-rush');
});

test('TC-30 海外空運不加價只加天數（台灣↔海外來回切換）', async ({ page }) => {
  await openForm(page);
  await pick(page, LABEL.product, '一般雙面板');
  await qtyInput(page).fill('100');
  for (const [region, days] of [[OS, 9], [TW, 6], [OS, 9], [TW, 6]] as const) {
    await pick(page, LABEL.region, region);
    await expectDetail(page, { 總金額: '20,000 元', 預計交期: `${days} 天` });
  }
});
