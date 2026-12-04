import { RESET_ENABLED, ensurePrecondition } from './env';

/** 結束後把環境還原為 6 筆範例資料，方便下一個人直接手動測試 */
export default async function globalTeardown() {
  if (RESET_ENABLED) await ensurePrecondition('PC-S');
}
