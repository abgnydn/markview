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
    // Runner networks that drop UDP/443 can make Chromium fail fetches with
    // net::ERR_QUIC_PROTOCOL_ERROR. Verify the deployed app over TCP so the
    // smoke test does not report runner-network QUIC failures as app defects.
    launchOptions: { args: ['--disable-quic'] },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
