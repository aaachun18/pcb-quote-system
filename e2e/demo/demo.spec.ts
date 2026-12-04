/**
 * 操作示範錄影：新增報價 → 即時試算 → 急件規則 → 送出 → 列表篩選 → 審核。
 * 不是測試案例；畫面上加了模擬游標與步驟字幕，方便觀看者理解。
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { ensurePrecondition } from '../support/env';
import { LABEL, expectDetail, expectEmptyPreview, formItem, qtyInput, rows, rushSwitch, segment, submitBtn, waitTable } from '../support/ui';

/** 每個頁面載入時注入模擬游標與字幕區（錄影不會拍到真正的滑鼠） */
const OVERLAY = () => {
  const install = () => {
    if (document.getElementById('__demo_cursor')) return;
    const cursor = document.createElement('div');
    cursor.id = '__demo_cursor';
    Object.assign(cursor.style, {
      position: 'fixed', left: '0', top: '0', width: '22px', height: '22px', marginLeft: '-11px', marginTop: '-11px',
      borderRadius: '50%', background: 'rgba(255, 77, 79, 0.35)', border: '2px solid rgba(255, 77, 79, 0.9)',
      pointerEvents: 'none', zIndex: '2147483647', transition: 'transform 0.12s',
    });
    document.body.appendChild(cursor);
    document.addEventListener('mousemove', (e) => {
      cursor.style.left = `${e.clientX}px`;
      cursor.style.top = `${e.clientY}px`;
    }, true);
    document.addEventListener('mousedown', () => (cursor.style.transform = 'scale(0.6)'), true);
    document.addEventListener('mouseup', () => (cursor.style.transform = 'scale(1)'), true);

    const caption = document.createElement('div');
    caption.id = '__demo_caption';
    Object.assign(caption.style, {
      position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)', maxWidth: '80%',
      padding: '12px 24px', borderRadius: '8px', background: 'rgba(0, 0, 0, 0.78)', color: '#fff',
      font: '600 22px/1.4 "Microsoft JhengHei", "Noto Sans TC", sans-serif', textAlign: 'center',
      pointerEvents: 'none', zIndex: '2147483646', display: 'none',
    });
    document.body.appendChild(caption);
  };
  if (document.body) install();
  else document.addEventListener('DOMContentLoaded', install);
};

const pause = (page: Page, ms: number) => page.waitForTimeout(ms);

async function caption(page: Page, text: string, hold = 1500) {
  await page.evaluate((t) => {
    const el = document.getElementById('__demo_caption')!;
    el.textContent = t;
    el.style.display = t ? 'block' : 'none';
  }, text);
  await pause(page, hold);
}

/** 以看得見的速度把游標移到元素中央再點擊 */
async function clickOn(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 20 });
  await pause(page, 250);
  await target.click();
  await pause(page, 400);
}

async function choose(page: Page, label: string, option: string) {
  await clickOn(page, formItem(page, label).locator('.ant-select'));
  await clickOn(page, page.locator(`.ant-select-dropdown:visible .ant-select-item-option[title="${option}"]`));
}

test.beforeAll(async () => {
  await ensurePrecondition('PC-S');
});

test('操作示範', async ({ page }) => {
  await page.addInitScript(OVERLAY);
  await page.goto('/');
  await expect(page.locator(`label:text-is("${LABEL.product}")`)).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.mouse.move(720, 450);
  await caption(page, 'PCB 工單報價試算系統：Excel 報價邏輯 Web 化', 2500);

  // ① 輸入條件，即時試算
  await caption(page, '① 選擇客戶、產品並輸入數量，右側由後端即時試算', 800);
  await choose(page, LABEL.tier, 'VIP');
  await choose(page, LABEL.product, '一般雙面板');
  await clickOn(page, qtyInput(page));
  await page.keyboard.type('600', { delay: 200 });
  await expectDetail(page, { 總金額: '110,400 元', 預計交期: '7 天' });
  await caption(page, '600 片落在 500～999 片級距 → 單價打 92 折；交期 5 + ⌈600÷500⌉ = 7 天', 3500);

  // ② 急件
  await caption(page, '② 勾選急件：總金額加收 20%，交期減 2 天', 600);
  await clickOn(page, rushSwitch(page));
  await expectDetail(page, { 總金額: '132,480 元', 預計交期: '5 天' });
  await pause(page, 2500);

  // ③ 海外空運
  await caption(page, '③ 改為海外空運：交期再加 3 天', 600);
  await choose(page, LABEL.region, '海外空運');
  await expectDetail(page, { 總金額: '132,480 元', 預計交期: '8 天' });
  await pause(page, 2500);

  // ④ 例外規則
  await caption(page, '④ 老員工的隱藏規則：軟硬結合板不接受急件', 600);
  await choose(page, LABEL.product, '軟硬結合板');
  await expectEmptyPreview(page, '軟硬結合板不接受急件，請取消急件後再試算');
  await expect(submitBtn(page)).toBeDisabled();
  await caption(page, '系統即時提示原因並停用送出（後端 API 同樣會拒絕）', 3500);

  // ⑤ 改回一般雙面板並送出
  await caption(page, '⑤ 改回一般雙面板，送出報價單（後端重新計算後存入資料庫）', 600);
  await choose(page, LABEL.product, '一般雙面板');
  await expectDetail(page, { 總金額: '132,480 元', 預計交期: '8 天' });
  await pause(page, 1000);
  await clickOn(page, submitBtn(page));
  await expect(page.locator('.ant-result-title')).toContainText('報價單已建立');
  await pause(page, 3000);

  // ⑥ 列表
  await caption(page, '⑥ 歷史報價：最新的報價單在最上方，狀態為「待審核」', 600);
  await clickOn(page, page.getByRole('button', { name: '前往報價列表' }));
  await waitTable(page);
  await pause(page, 2500);

  await caption(page, '⑦ 依審核狀態篩選：待審核', 600);
  await clickOn(page, segment(page, '待審核'));
  await waitTable(page);
  await pause(page, 2000);

  // ⑧ 審核
  await caption(page, '⑧ 審核：核准並填寫備註', 600);
  const first = rows(page).first();
  await clickOn(page, first.locator('button').filter({ hasText: /核\s*准/ }));
  const modal = page.locator('.ant-modal:visible');
  await expect(modal).toBeVisible();
  await clickOn(page, modal.locator('textarea'));
  await page.keyboard.type('急件已確認，可排產', { delay: 120 });
  await pause(page, 800);
  await clickOn(page, modal.locator('.ant-modal-footer button.ant-btn-primary'));
  await expect(modal).toBeHidden();
  await waitTable(page);
  await pause(page, 1500);

  await caption(page, '⑨ 切換到「已核准」，剛審核的報價單出現在這裡', 600);
  await clickOn(page, segment(page, '已核准'));
  await waitTable(page);
  await pause(page, 3000);

  await caption(page, '示範結束', 2000);
});
