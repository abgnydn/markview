import { test, expect } from '@playwright/test';
import { ATMOSPHERES } from '../src/components/atmosphere/atmospheres';

// Smoke matrix against the deployed site. Change this to [390, 844] etc. only
// with a corresponding update to VISUAL_QA.md; full multi-painting coverage
// remains in visual/atmospheres.spec.ts and its sharded workflow.
const sizes = [
  [390, 844],
  [844, 390],
  [768, 1024],
  [1440, 900],
] as const;

const allowedMarketingOrigins = new Set([
  'https://static.cloudflareinsights.com',
  'https://cloudflareinsights.com',
]);
const cases = [
  { id: 'none', index: 0, key: 'none', credit: '' },
  ...Object.values(ATMOSPHERES).map(pack => ({
    id: pack.id,
    index: 0,
    key: pack.paintings[0].key,
    credit: pack.paintings[0].attributionDetail,
  })),
];

for (const [width, height] of sizes) {
  for (const theme of ['light', 'dark'] as const) {
    for (const item of cases) {
      test(`${width}x${height} ${theme} ${item.id} ${item.key}`, async ({ page, baseURL }, info) => {
        if (!baseURL) throw new Error('Production baseURL is required');
        const appOrigin = new URL(baseURL).origin;
        const errors: string[] = [];
        const failedRequests: Array<{ method: string; url: string; error: string }> = [];
        const finishedUrls = new Set<string>();
        const badResponses: string[] = [];
        const externalRequests: string[] = [];

        await page.setViewportSize({ width, height });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        await page.addInitScript(({ theme, id, index }) => {
          localStorage.setItem('markview-theme', theme);
          localStorage.setItem('markview-atmosphere', id);
          localStorage.setItem('markview-painting-tempo', 'manual');
          sessionStorage.setItem('markview-painting-' + id, String(index));
        }, { theme, id: item.id, index: item.index });

        page.on('pageerror', error => errors.push(error.message));
        page.on('request', request => {
          try {
            const url = new URL(request.url());
            if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== appOrigin) {
              externalRequests.push(request.url());
            }
          } catch {
            // Ignore non-URL request identifiers (for example data: documents).
          }
        });
        page.on('requestfailed', request => {
          try {
            if (new URL(request.url()).origin === appOrigin) {
              failedRequests.push({
                method: request.method(),
                url: request.url(),
                error: request.failure()?.errorText ?? 'unknown error',
              });
            }
          } catch {
            // Ignore non-URL request identifiers.
          }
        });
        page.on('requestfinished', request => {
          try {
            const url = request.url();
            if (new URL(url).origin === appOrigin) finishedUrls.add(url);
          } catch {
            // Ignore non-URL request identifiers.
          }
        });
        page.on('response', response => {
          try {
            const url = new URL(response.url());
            if (url.origin === appOrigin && response.status() >= 400) {
              badResponses.push(`${response.status()} ${response.url()}`);
            }
          } catch {
            // Ignore non-URL response identifiers.
          }
        });

        const response = await page.goto('/');
        expect(response?.ok()).toBe(true);
        await page.getByRole('button', { name: /open editor/i }).first().click();
        await expect(page.locator('.viewer-main')).toBeVisible({ timeout: 30000 });
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.locator('html')).toHaveAttribute('data-atmosphere', item.id);
        if (item.id !== 'none') {
          if (width > 768) {
            await expect(page.locator('.atmosphere-credit-detail').first()).toHaveText(item.credit);
            await expect(page.locator('.atmosphere-painting')).not.toHaveClass(/atmosphere-swapping/);
            const painting = page.locator('img.atmosphere-image').first();
            await expect.poll(async () => painting.evaluate(image => {
              const element = image as HTMLImageElement;
              return element.complete && element.naturalWidth > 0;
            }), { timeout: 15_000 }).toBe(true);
          } else {
            // At <=768px the reading paper spans the viewport; the painting is
            // intentionally not mounted there (viewer-page.tsx).
            await expect(page.locator('.atmosphere-painting')).toHaveCount(0);
            await expect(page.locator('.atmosphere')).toHaveCount(0);
          }
        }
        await page.evaluate(async () => { await document.fonts.ready; });
        await expect(page.locator('.content-loading')).toHaveCount(0, { timeout: 15000 });
        const documentText = page.locator('.viewer-content .markdown-content').first();
        await expect(documentText).toBeVisible();
        await expect(documentText).toContainText(/\S/);
        await expect.poll(async () => documentText.evaluate(el => {
          for (let node: Element | null = el; node; node = node.parentElement) {
            const style = getComputedStyle(node);
            if (Number(style.opacity) < 0.99 || style.visibility !== 'visible') return false;
          }
          return true;
        })).toBe(true);
        await page.evaluate(async () => {
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        });

        const layout = await page.evaluate(() => {
          const toolbar = document.querySelector('.mv-atm-dots')?.getBoundingClientRect();
          return {
            innerWidth,
            innerHeight,
            devicePixelRatio,
            scrollWidth: document.documentElement.scrollWidth,
            overflow: document.documentElement.scrollWidth - innerWidth,
            toolbar: toolbar ? { x: toolbar.x, y: toolbar.y, width: toolbar.width, height: toolbar.height } : null,
            offenders: Array.from(document.querySelectorAll('body *')).map(el => {
              const rect = el.getBoundingClientRect();
              return { tag: el.tagName, className: el.getAttribute('class'), left: rect.left, right: rect.right };
            }).filter(el => el.right > innerWidth + 1 && el.left >= 0).sort((a, b) => b.right - a.right).slice(0, 40),
          };
        });
        const screenshot = await page.screenshot({ animations: 'disabled', path: info.outputPath('viewport.png') });
        await info.attach('viewport', { body: screenshot, contentType: 'image/png' });
        await info.attach('layout', { body: JSON.stringify(layout, null, 2), contentType: 'application/json' });

        if (item.id !== 'none' && width <= 600 && layout.toolbar) {
          expect(layout.toolbar.x).toBeGreaterThanOrEqual(0);
          expect(layout.toolbar.x + layout.toolbar.width).toBeLessThanOrEqual(width + 1);
        }
        const unexpectedExternal = externalRequests.filter(url => !allowedMarketingOrigins.has(new URL(url).origin));
        expect(unexpectedExternal).toEqual([]);
        // Firefox reports a duplicate image preload as NS_BINDING_ABORTED and
        // Chromium can report a cancelled duplicate as net::ERR_ABORTED when
        // the same URL also finishes successfully for the rendered element.
        // Keep real failed loads in the assertion.
        expect(failedRequests.filter(({ url, error }) => {
          const aborted = error === 'NS_BINDING_ABORTED' || error === 'net::ERR_ABORTED';
          return !(aborted && finishedUrls.has(url));
        })).toEqual([]);
        expect(badResponses).toEqual([]);
        expect(layout.overflow, JSON.stringify(layout)).toBeLessThanOrEqual(1);
        expect(errors).toEqual([]);
      });
    }
  }
}
