/**
 * 4.5 資料庫 TC-32～TC-34（API＋MySQL 查詢，風險 R-01：確認 MySQL 的 DECIMAL 與 utf8mb4 行為）
 * 前置：PC-U（不限資料）
 */
import { expect, test } from '@playwright/test';
import { BASE, api, createQuote, total } from '../support/api';
import { sql } from '../support/env';

test('TC-32 建立報價單：後端重算、快照存入、單號格式', async () => {
  let q: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  await test.step('步驟 1：夾帶偽造的計算欄位與狀態 → 201', async () => {
    const r = await api('POST', '/api/quotes', { ...BASE, total_amount: 1, unit_price: 1, lead_time_days: 1, status: 'APPROVED' });
    expect(r.status).toBe(201);
    q = r.json;
  });
  await test.step('步驟 2：偽造值全被忽略，存入後端計算結果', async () => {
    expect({
      status: q.status,
      base_unit_price: Number(q.base_unit_price),
      discount_rate: Number(q.discount_rate),
      unit_price: Number(q.unit_price),
      subtotal: Number(q.subtotal),
      rush_surcharge: Number(q.rush_surcharge),
      total_amount: Number(q.total_amount),
      lead_time_days: q.lead_time_days,
      review_note: q.review_note,
      reviewed_at: q.reviewed_at,
    }).toEqual({
      status: 'PENDING', base_unit_price: 200, discount_rate: 0.92, unit_price: 184, subtotal: 110400,
      rush_surcharge: 22080, total_amount: 132480, lead_time_days: 5, review_note: null, reviewed_at: null,
    });
  });
  await test.step('步驟 3：單號 Q-YYYYMMDD-{id:04d}，日期＝created_at 日期', async () => {
    const m = String(q.quote_no).match(/^Q-(\d{8})-(\d{4,})$/);
    expect(m, q.quote_no).not.toBeNull();
    expect(m![1]).toBe(String(q.created_at).slice(0, 10).replaceAll('-', ''));
    expect(Number(m![2])).toBe(q.id);
  });
  await test.step('步驟 4：連續建立 5 筆，單號互不相同', async () => {
    const nos = [];
    for (let i = 0; i < 5; i++) nos.push((await createQuote()).quote_no);
    expect(new Set(nos).size).toBe(5);
  });
  await test.step('步驟 5：MySQL 中的值與欄位型別（無精度遺失）', async () => {
    const [row] = sql(`SELECT quote_no, unit_price, subtotal, rush_surcharge, total_amount, lead_time_days, status FROM quotes WHERE id=${q.id}`);
    expect(row).toEqual([q.quote_no, '184.00', '110400.00', '22080.00', '132480', '5', 'PENDING']);
    const types = Object.fromEntries(
      sql(
        "SELECT COLUMN_NAME, COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='quotes' " +
          "AND COLUMN_NAME IN ('base_unit_price','discount_rate','unit_price','subtotal','rush_surcharge','total_amount')",
      ),
    );
    expect(types).toEqual({
      base_unit_price: 'decimal(12,2)', discount_rate: 'decimal(4,2)', unit_price: 'decimal(12,2)',
      subtotal: 'decimal(14,2)', rush_surcharge: 'decimal(14,2)', total_amount: 'decimal(14,0)',
    });
  });
});

test('TC-33 軟硬結合板 + 急件不寫入 DB', async () => {
  const before = await total();
  const [[countBefore]] = sql('SELECT COUNT(*) FROM quotes');
  const r = await api('POST', '/api/quotes', { ...BASE, product_type: 'RIGID_FLEX' });
  expect(r.status).toBe(400);
  expect(r.json.detail.code).toBe('RUSH_NOT_ALLOWED');
  expect(await total()).toBe(before);
  expect(sql('SELECT COUNT(*) FROM quotes')[0][0]).toBe(countBefore);
});

test('TC-34 單筆查詢與找不到資料', async () => {
  const created = await createQuote({ customer_tier: 'VIP' });
  await test.step('步驟 1、2：GET /api/quotes/{id} 與建立回應完全相同', async () => {
    const r = await api('GET', `/api/quotes/${created.id}`);
    expect(r.status).toBe(200);
    expect(r.json).toEqual(created);
  });
  await test.step('步驟 3：不存在的 id → 404 QUOTE_NOT_FOUND', async () => {
    const r = await api('GET', '/api/quotes/99999');
    expect(r.status).toBe(404);
    expect(r.json).toEqual({ detail: { code: 'QUOTE_NOT_FOUND', message: '找不到報價單（id=99999）。' } });
  });
  await test.step('步驟 4：中文備註以 UTF-8 存入，無亂碼', async () => {
    const note = '同意，VIP 急件已確認';
    expect((await api('PATCH', `/api/quotes/${created.id}/status`, { status: 'APPROVED', review_note: note })).status).toBe(200);
    const [[hex]] = sql(`SELECT HEX(review_note) FROM quotes WHERE id=${created.id}`);
    expect(hex).toBe(Buffer.from(note, 'utf8').toString('hex').toUpperCase());
    expect((await api('GET', `/api/quotes/${created.id}`)).json.review_note).toBe(note);
  });
});
