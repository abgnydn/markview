import { availableParallelism } from 'node:os';
import { defineConfig } from '@playwright/test';

// Each case boots the full production app. Default to half the CPU cores,
// capped at 4 workers, to cut wall time without exhausting RAM on 16 GB
// machines. Override with PRODUCTION_VISUAL_WORKERS when needed.
const defaultWorkers = Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2)));
const configuredWorkers = Number.parseInt(process.env.PRODUCTION_VISUAL_WORKERS ?? '', 10);
const workers = Number.isInteger(configuredWorkers) && configuredWorkers > 0
  ? configuredWorkers
  : defaultWorkers;

export default defineConfig({
  testDir: './production-visual',
  timeout: 120_000,
  fullyParallel: true,
  workers,
  reporter: [['list'], ['html', { outputFolder: 'production-visual-report', open: 'never' }]],
  outputDir: 'production-visual-results',
  use: {
    baseURL: process.env.PRODUCTION_BASE_URL ?? 'https://markview.ai',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        // Runner networks that drop UDP/443 can make Chromium fail fetches
        // with net::ERR_QUIC_PROTOCOL_ERROR. Verify the deployed app over TCP.
        launchOptions: { args: ['--disable-quic'] },
      },
    },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
});
