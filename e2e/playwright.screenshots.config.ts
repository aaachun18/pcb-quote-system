import { defineConfig, devices } from '@playwright/test';
import { FRONTEND_URL } from './support/env';

/**
 * README 系統截圖（輸出到 docs/screenshots/）。
 * 執行：npm run screenshots（開始前會把測試環境重置為 6 筆範例資料 PC-S）
 */
export default defineConfig({
  testDir: './screenshots',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 300_000,
  globalSetup: './support/global-setup.ts',
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: FRONTEND_URL,
    locale: 'zh-TW',
    timezoneId: 'Asia/Taipei',
    viewport: { width: 1440, height: 900 },
    channel: process.env.E2E_BROWSER_CHANNEL || undefined,
  },
});
