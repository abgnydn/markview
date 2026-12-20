import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './production-visual',
  timeout: 120_000,
  fullyParallel: true,
  workers: 2,
  reporter: [['list'], ['html', { outputFolder: 'production-visual-report', open: 'never' }]],
  outputDir: 'production-visual-results',
  use: {
    baseURL: process.env.PRODUCTION_BASE_URL ?? 'https://markview.ai',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
});
