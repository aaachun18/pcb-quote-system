/** 顯示用格式化（只處理顯示，不做任何計算）。 */

const integerFormatter = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 });
const moneyFormatter = new Intl.NumberFormat('zh-TW', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** 千分位整數，例如 132480 → "132,480" */
export function formatInteger(value: number): string {
  return integerFormatter.format(value);
}

/** 千分位金額，保留至多兩位小數，例如 722.5 → "722.5" */
export function formatMoney(value: number): string {
  return moneyFormatter.format(value);
}

/** 折扣率顯示，例如 0.92 → "92 折"，1 → "無折扣" */
export function formatDiscountRate(rate: number): string {
  if (rate >= 1) return '無折扣';
  const percent = Math.round(rate * 100);
  return `${percent % 10 === 0 ? percent / 10 : percent} 折`;
}

/** "2026-12-04T10:20:30" → "2026-12-04 10:20" */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  return value.replace('T', ' ').slice(0, 16);
}
