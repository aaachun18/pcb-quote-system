import { API_URL } from './env';

/** 測試規格書 3.4 的共用請求基準 BASE */
export const BASE = {
  customer_tier: 'REGULAR',
  product_type: 'DOUBLE_SIDED',
  quantity: 600,
  is_rush: true,
  delivery_region: 'TAIWAN',
} as const;

export type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function api(method: string, p: string, body?: unknown): Promise<{ status: number; json: Json }> {
  const r = await fetch(API_URL + p, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  return { status: r.status, json: text ? JSON.parse(text) : null };
}

export const total = async (): Promise<number> => (await api('GET', '/api/quotes?page=1&page_size=1')).json.total;

/** 回傳去掉指定欄位的請求 */
export function without<T extends object>(obj: T, key: keyof T): Partial<T> {
  const copy = { ...obj };
  delete copy[key];
  return copy;
}

/** 建立一筆報價單並回傳完整資料 */
export async function createQuote(overrides: Record<string, unknown> = {}): Promise<Json> {
  const r = await api('POST', '/api/quotes', { ...BASE, ...overrides });
  if (r.status !== 201) throw new Error(`建立報價單失敗：${r.status} ${JSON.stringify(r.json)}`);
  return r.json;
}
