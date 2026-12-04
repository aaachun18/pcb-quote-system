import { defineConfig, devices } from '@playwright/test';
import { FRONTEND_URL } from './support/env';

/**
 * 系統測試設定。
 * - 測試會改變資料庫內容，且部分檔案開頭會重置環境，所以一律依檔名順序單執行緒執行。
 * - 對象是 docker compose 測試環境（預設專案 pcb-quote-test、設定檔 ../.env.test），見 e2e/README.md。
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 5_000 },
  globalSetup: './support/global-setup.ts',
  globalTeardown: './support/global-teardown.ts',
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: FRONTEND_URL,
    locale: 'zh-TW',
    timezoneId: 'Asia/Taipei',
    viewport: { width: 1920, height: 1080 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1920, height: 1080 },
        // 設 E2E_BROWSER_CHANNEL=chrome 可改用本機安裝的 Google Chrome，免下載 Playwright 瀏覽器
        channel: process.env.E2E_BROWSER_CHANNEL || undefined,
      },
    },
  ],
});
