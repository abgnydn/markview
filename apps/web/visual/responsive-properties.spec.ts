import { test, expect } from '@playwright/test';

// Reproducible boundary and pseudo-random samples; no new dependency.
const widths = [280, 320, 359, 360, 375, 389, 390, 599, 600, 601, 767, 768, 769, 1023, 1024, 1025, 1440, 1920, 3840];
let seed = 20261219;
for (let i = 0; i < 24; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  widths.push(280 + seed % 1641);
}
for (const theme of ['light', 'dark'] as const) {
  test('responsive geometry properties ' + theme, async ({ page }, info) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.addInitScript(({ theme }) => {
      localStorage.setItem('markview-theme', theme);
      localStorage.setItem('markview-atmosphere', 'fuji');
      localStorage.setItem('markview-painting-tempo', 'manual');
    }, { theme });
    await page.goto('/');
    await page.getByRole('button', { name: /open editor/i }).first().click();
    await expect(page.locator('.viewer-main')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('html')).toHaveAttribute('data-atmosphere', 'fuji');
    await expect(page.locator('.content-loading')).toHaveCount(0, { timeout: 15000 });
    await page.evaluate(async () => { await document.fonts.ready; });
    const results = [];
    for (const width of widths) {
      for (const height of [390, 844]) {
        await page.setViewportSize({ width, height });
        const geometry = await page.evaluate(async () => {
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          const rect = document.querySelector('.viewer-content')?.getBoundingClientRect();
          return { overflow: document.documentElement.scrollWidth - innerWidth, left: rect?.left ?? -Infinity, right: rect?.right ?? Infinity, contentWidth: rect?.width ?? 0 };
        });
        results.push({ width, height, ...geometry });
        expect.soft(geometry.overflow, width + 'x' + height + ' root overflow').toBeLessThanOrEqual(1);
        expect.soft(geometry.left, width + 'x' + height + ' content left').toBeGreaterThanOrEqual(-1);
        expect.soft(geometry.right, width + 'x' + height + ' content right').toBeLessThanOrEqual(width + 1);
        expect.soft(geometry.contentWidth).toBeGreaterThan(0);
      }
    }
    await info.attach('geometry-sweep', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
  });
}
