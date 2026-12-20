import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './visual',
  timeout: 90_000,
  fullyParallel: true,
  workers: 2,
  reporter: [['list'], ['html', { outputFolder: 'visual-report', open: 'never' }]],
  outputDir: 'visual-results',
  use: { baseURL: 'http://localhost:3000', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: { command: 'bunx vite --port 3000 --strictPort', url: 'http://localhost:3000', reuseExistingServer: !process.env.CI, timeout: 120_000 },
});
