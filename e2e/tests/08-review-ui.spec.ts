/**
 * 4.6 前端審核操作 TC-44（前置：PC-S，開始前自動重置）
 */
import { expect, test } from '@playwright/test';
import { api } from '../support/api';
import { ensurePrecondition } from '../support/env';
import { evidence, quoteSuffixes, reviewButton, rowOf, reloadList, rows, segment, sleep, trackApi, waitTable } from '../support/ui';

test.beforeAll(async () => {
  test.setTimeout(300_000);
  await ensurePrecondition('PC-S');
});

test('TC-44 前端審核操作', async ({ page, context }) => {
  const net = trackApi(page);
  const modal = page.locator('.ant-modal:visible');
  const statusCell = (suffix: string) => rowOf(page, suffix).locator('td').nth(9);
  await page.goto('/quotes');
  await waitTable(page);

  await test.step('步驟 1：只有待審核的列有「核准」「退回」按鈕', async () => {
    const withButtons: string[] = [];
    for (const r of await rows(page).all()) {
      const suffix = (await r.locator('td').first().innerText()).trim().slice(-4);
      const n = await r.locator('button').filter({ hasText: /核\s*准|退\s*回/ }).count();
      if (n === 2) withButtons.push(suffix);
      else expect((await r.locator('td').last().innerText()).trim(), suffix).toBe('—');
    }
    expect(withButtons.sort()).toEqual(['0004', '0005', '0006']);
  });
  await test.step('步驟 2：核准視窗內容', async () => {
    await reviewButton(page, '0005', '核准').click();
    await expect(modal.locator('.ant-modal-title')).toHaveText(/^核准報價單 Q-\d{8}-0005$/);
    await expect(modal.locator('.ant-typography').first()).toHaveText('總金額 NT$ 600 元，數量 1 片，交期 4 天。');
    await expect(modal.locator('textarea')).toHaveAttribute('placeholder', '審核備註（選填）');
    await expect(modal.locator('.ant-input-data-count')).toHaveText(/^0 \/ 255$/);
    await evidence(page, test.info(), 'TC-44-2-approve-modal');
  });
  await test.step('步驟 3：取消 → 視窗關閉，不送 PATCH', async () => {
    net.reset();
    await modal.getByRole('button', { name: /取\s*消/ }).click();
    await expect(modal).toHaveCount(0);
    await sleep(300);
    expect(net.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
    await expect(statusCell('0005')).toHaveText('待審核');
  });
  await test.step('步驟 4：填備註核准 → 成功訊息、狀態更新、按鈕消失、tooltip 顯示審核資訊', async () => {
    await reviewButton(page, '0005', '核准').click();
    await modal.locator('textarea').fill('急件已確認');
    net.reset();
    await modal.getByRole('button', { name: /確認核准/ }).click();
    await expect(page.locator('.ant-message-notice').last()).toHaveText(/Q-\d{8}-0005 已核准/);
    await waitTable(page);
    expect(JSON.parse(net.calls.find((c) => c.method === 'PATCH')!.body!)).toEqual({ status: 'APPROVED', review_note: '急件已確認' });
    await expect(statusCell('0005')).toHaveText('已核准');
    await expect(rowOf(page, '0005').locator('button')).toHaveCount(0);
    await statusCell('0005').locator('.ant-tag').hover();
    const tip = page.locator('.ant-tooltip:visible');
    await expect(tip).toContainText(/審核時間：\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    await expect(tip).toContainText('備註：急件已確認');
    await evidence(page, test.info(), 'TC-44-4-approved-tooltip');
    await page.mouse.move(0, 0);
  });
  await test.step('步驟 5：不填備註退回 → 紅色確認鈕、review_note 為 null', async () => {
    await reviewButton(page, '0004', '退回').click();
    const ok = modal.getByRole('button', { name: /確認退回/ });
    await expect(ok).toHaveClass(/ant-btn-dangerous/);
    await expect(modal.locator('textarea')).toHaveAttribute('placeholder', '請填寫退回原因（選填）');
    await evidence(page, test.info(), 'TC-44-5-reject-modal');
    net.reset();
    await ok.click();
    await expect(page.locator('.ant-message-notice').filter({ hasText: /-0004 已退回/ })).toBeVisible();
    await waitTable(page);
    expect(JSON.parse(net.calls.find((c) => c.method === 'PATCH')!.body!)).toEqual({ status: 'REJECTED', review_note: null });
    await expect(statusCell('0004')).toHaveText('已退回');
    expect((await api('GET', '/api/quotes/4')).json.review_note).toBeNull();
  });
  await test.step('步驟 6：兩個分頁同時審核同一筆 → 後送出的顯示錯誤並重新載入', async () => {
    const pageB = await context.newPage();
    await pageB.goto('/quotes');
    await waitTable(pageB);
    await reviewButton(page, '0006', '核准').click();
    await modal.getByRole('button', { name: /確認核准/ }).click();
    await expect(page.locator('.ant-message-notice').filter({ hasText: /-0006 已核准/ })).toBeVisible();

    await reviewButton(pageB, '0006', '退回').click();
    await pageB.locator('.ant-modal:visible').getByRole('button', { name: /確認退回/ }).click();
    await expect(pageB.locator('.ant-message-notice').last()).toHaveText(
      '報價單目前為「已核准」，無法變更為「已退回」。只有待審核的報價單可以核准或退回。',
    );
    await waitTable(pageB);
    await expect(rowOf(pageB, '0006').locator('td').nth(9)).toHaveText('已核准');
    await expect(rowOf(pageB, '0006').locator('button')).toHaveCount(0);
    await evidence(pageB, test.info(), 'TC-44-6-concurrent-error');
    await pageB.close();
  });
  await test.step('步驟 7：「待審核」篩選不再出現已處理的單', async () => {
    await page.reload();
    await waitTable(page);
    await reloadList(page, () => segment(page, '待審核').click());
    const pending = await quoteSuffixes(page);
    expect(pending.filter((s) => ['0004', '0005', '0006'].includes(s))).toEqual([]);
  });
});
