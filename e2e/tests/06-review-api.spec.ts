/**
 * 4.6 審核狀態變更 TC-39～TC-43（API，MySQL 環境；前置：PC-U）
 * 另含規格書 F-05 的補驗：REJECTED → REJECTED／PENDING。
 */
import { expect, test } from '@playwright/test';
import { api, createQuote } from '../support/api';
import { sql } from '../support/env';

const patch = (id: number, body: object) => api('PATCH', `/api/quotes/${id}/status`, body);
const LABEL: Record<string, string> = { PENDING: '待審核', APPROVED: '已核准', REJECTED: '已退回' };
const transitionError = (from: string, to: string) => ({
  detail: {
    code: 'INVALID_STATUS_TRANSITION',
    message: `報價單目前為「${LABEL[from]}」，無法變更為「${LABEL[to]}」。只有待審核的報價單可以核准或退回。`,
  },
});

test('TC-39 待審核 → 核准', async () => {
  const q = await createQuote({ customer_tier: 'VIP' });
  let approved: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  await test.step('步驟 1、2：核准成功，備註去除前後空白，計算欄位不變', async () => {
    const r = await patch(q.id, { status: 'APPROVED', review_note: '  同意，VIP 急件已確認  ' });
    expect(r.status).toBe(200);
    approved = r.json;
    expect(approved.status).toBe('APPROVED');
    expect(approved.review_note).toBe('同意，VIP 急件已確認');
    expect(approved.reviewed_at).toBeTruthy();
    for (const k of ['total_amount', 'unit_price', 'subtotal', 'rush_surcharge', 'lead_time_days']) expect(approved[k]).toEqual(q[k]);
  });
  await test.step('步驟 3：GET 與回應一致', async () => {
    expect((await api('GET', `/api/quotes/${q.id}`)).json).toEqual(approved);
  });
  await test.step('步驟 4：備註 256 字 → 422；255 字 → 200 並完整存入', async () => {
    const d = await createQuote();
    expect((await patch(d.id, { status: 'APPROVED', review_note: '字'.repeat(256) })).status).toBe(422);
    expect((await patch(d.id, { status: 'REJECTED', review_note: '字'.repeat(255) })).status).toBe(200);
    expect(sql(`SELECT CHAR_LENGTH(review_note) FROM quotes WHERE id=${d.id}`)[0][0]).toBe('255');
  });
});

test('TC-40 待審核 → 退回', async () => {
  const q = await createQuote();
  const r = await patch(q.id, { status: 'REJECTED', review_note: '數量需再確認' });
  expect(r.status).toBe(200);
  expect([r.json.status, r.json.review_note, Boolean(r.json.reviewed_at)]).toEqual(['REJECTED', '數量需再確認', true]);
  expect(sql(`SELECT status FROM quotes WHERE id=${q.id}`)[0][0]).toBe('REJECTED');
});

test('TC-41 已核准 → 任何狀態 → 拒絕', async () => {
  const q = await createQuote();
  await patch(q.id, { status: 'APPROVED' });
  for (const target of ['REJECTED', 'APPROVED', 'PENDING']) {
    const r = await patch(q.id, { status: target });
    expect(r.status, `APPROVED → ${target}`).toBe(400);
    expect(r.json).toEqual(transitionError('APPROVED', target));
  }
  expect((await api('GET', `/api/quotes/${q.id}`)).json.status).toBe('APPROVED');
  const p = await createQuote();
  expect((await patch(p.id, { status: 'PENDING' })).status, 'PENDING → PENDING').toBe(400);
});

test('TC-42 已退回 → 核准 → 拒絕（含 F-05 補驗）', async () => {
  const q = await createQuote();
  await patch(q.id, { status: 'REJECTED' });
  for (const target of ['APPROVED', 'REJECTED', 'PENDING']) {
    const r = await patch(q.id, { status: target });
    expect(r.status, `REJECTED → ${target}`).toBe(400);
    expect(r.json).toEqual(transitionError('REJECTED', target));
  }
  expect((await api('GET', `/api/quotes/${q.id}`)).json.status).toBe('REJECTED');
});

test('TC-43 審核不存在的報價單', async () => {
  const r = await patch(99999, { status: 'APPROVED' });
  expect(r.status).toBe(404);
  expect(r.json.detail.code).toBe('QUOTE_NOT_FOUND');
});
