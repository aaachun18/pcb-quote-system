import { defineConfig, devices } from '@playwright/test';
import { FRONTEND_URL } from './support/env';

/**
 * 操作示範錄影（輸出 .webm 到 test-results/，再由 npm run demo 複製到 docs/demo/）。
 * 執行：npm run demo（開始前會把測試環境重置為 6 筆範例資料 PC-S）
 */
const SIZE = { width: 1440, height: 900 };

export default defineConfig({
  testDir: './demo',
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
    viewport: SIZE,
    deviceScaleFactor: 1,
    video: { mode: 'on', size: SIZE },
    channel: process.env.E2E_BROWSER_CHANNEL || undefined,
  },
});
