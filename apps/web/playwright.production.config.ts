import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './production-smoke',
  timeout: 45000,
  retries: 1,
  workers: 1,
  outputDir: 'production-results',
  use: {
    baseURL: process.env.PRODUCTION_BASE_URL ?? 'https://markview.ai',
    browserName: 'chromium',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
