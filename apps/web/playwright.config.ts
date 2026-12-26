import { defineConfig, devices } from '@playwright/test';

// E2E serves the app either from the Vite dev server (default) or, with
// PW_PREVIEW=1, from the production build via `vite preview` (CI uses the
// preview: bundled chunks load far faster than unbundled dev ESM from 142
// fresh browser contexts). PW_PORT lets a local run use a free port without
// a throwaway config file.
const port = process.env.PW_PORT || '3000';
const preview = process.env.PW_PREVIEW === '1';
const ciWorkers = Number(process.env.PLAYWRIGHT_WORKERS) || 4;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Each test gets an isolated context (fresh IndexedDB), so parallel workers
  // are safe. GitHub's ubuntu runner has 4 vCPUs — use all of them.
  workers: process.env.CI ? ciWorkers : undefined,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    // Pin the port (vite silently falls back when it is taken, which strands
    // the suite against baseURL) and give a cold start room to breathe.
    command: preview
      ? `bunx vite preview --port ${port} --strictPort`
      : `bunx vite --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});
