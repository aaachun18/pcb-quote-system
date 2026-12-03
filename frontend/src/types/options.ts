/**
 * 選項的聯合型別與中文標籤。
 *
 * 型別來自後端 OpenAPI（不手動維護第二份）；中文標籤以後端 GET /api/options 為準，
 * 這裡的 FALLBACK_OPTIONS 只在後端選項 API 尚未回應或失敗時使用，文字與作業 PDF 原文一致。
 */
import type { Options } from '../api/client';
import type { components } from '../api/schema';

export type CustomerTier = components['schemas']['CustomerTier'];
export type ProductType = components['schemas']['ProductType'];
export type DeliveryRegion = components['schemas']['DeliveryRegion'];
export type QuoteStatus = components['schemas']['QuoteStatus'];

export const RUSH_NOT_ALLOWED_MESSAGE = '軟硬結合板因製程固定，不接受急件。';

export const FALLBACK_OPTIONS: Options = {
  customer_tiers: [
    { value: 'VIP', label: 'VIP' },
    { value: 'REGULAR', label: '一般' },
    { value: 'NEW', label: '新客戶' },
  ],
  product_types: [
    { value: 'HIGH_END_MULTILAYER', label: '高階多層板', rush_allowed: true },
    { value: 'DOUBLE_SIDED', label: '一般雙面板', rush_allowed: true },
    { value: 'RIGID_FLEX', label: '軟硬結合板', rush_allowed: false },
  ],
  delivery_regions: [
    { value: 'TAIWAN', label: '台灣本島' },
    { value: 'OVERSEAS_AIR', label: '海外空運' },
  ],
  statuses: [
    { value: 'PENDING', label: '待審核' },
    { value: 'APPROVED', label: '已核准' },
    { value: 'REJECTED', label: '已退回' },
  ],
  rush_not_allowed_message: RUSH_NOT_ALLOWED_MESSAGE,
};

export const STATUS_COLORS: Record<QuoteStatus, string> = {
  PENDING: 'gold',
  APPROVED: 'green',
  REJECTED: 'red',
};

/** 由選項清單查中文標籤，找不到時回傳原代碼。 */
export function labelOf<V extends string>(list: ReadonlyArray<{ value: V; label: string }>, value: V): string {
  return list.find((o) => o.value === value)?.label ?? value;
}
