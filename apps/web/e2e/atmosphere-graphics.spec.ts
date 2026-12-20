import { test, expect, type Page } from './fixtures';

const ALLOWED_EXTERNAL_ORIGINS = new Set([
  'https://static.cloudflareinsights.com',
  'https://cloudflareinsights.com',
]);

function observePage(page: Page, appOrigin: string) {
  const errors: string[] = [];
  const externalRequests: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    try {
      const url = new URL(request.url());
      if ((url.protocol !== 'http:' && url.protocol !== 'https:')) return;
      if (url.origin !== appOrigin && !ALLOWED_EXTERNAL_ORIGINS.has(url.origin)) {
        externalRequests.push(request.url());
      }
    } catch {
      // Ignore non-URL request identifiers.
    }
  });
  return { errors, externalRequests };
}

async function seedAtmosphere(page: Page, options: { full?: boolean } = {}) {
  await page.addInitScript((full: boolean) => {
    localStorage.setItem('markview-theme', 'dark');
    localStorage.setItem('markview-atmosphere', 'fuji');
    localStorage.setItem('markview-painting-tempo', 'manual');
    sessionStorage.setItem('markview-painting-fuji', '0');
    if (full) localStorage.setItem('mv-atmosphere-lite', '0');
    const state = window as unknown as { __mvWebglCalls?: number };
    state.__mvWebglCalls = 0;
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      contextId: string,
      ...args: unknown[]
    ) {
      if (contextId === 'webgl' || contextId === 'webgl2' || contextId === 'experimental-webgl') {
        state.__mvWebglCalls = (state.__mvWebglCalls ?? 0) + 1;
      }
      return (original as unknown as (...all: unknown[]) => RenderingContext | null).call(
        this,
        contextId,
        ...args,
      );
    } as typeof HTMLCanvasElement.prototype.getContext;
  }, options.full === true);
}

test.describe('atmosphere graphics on touch-only phones', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    colorScheme: 'dark',
    reducedMotion: 'no-preference',
  });

  test('defaults to a static lite painting with no WebGL or model download', async ({ page, baseURL }) => {
    if (!baseURL) throw new Error('baseURL is required');
    const observed = observePage(page, new URL(baseURL).origin);
    await seedAtmosphere(page);

    await page.goto('/');
    await page.getByRole('button', { name: /open editor/i }).first().click();
    await expect(page.locator('.viewer-main')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('html')).toHaveAttribute('data-atmosphere', 'fuji');

    const atmosphere = page.locator('.atmosphere-painting');
    await expect(atmosphere).toHaveClass(/atmosphere-lite/);
    await expect(page.locator('body')).toHaveClass(/mv-lite/);
    await expect(atmosphere.locator('.atmosphere-cursor-canvas')).toHaveCount(0);
    await expect(atmosphere.locator('.atmosphere-birds')).toHaveCount(0);
    await expect(atmosphere.locator('.atmosphere-creatures')).toHaveCount(0);

    const painting = atmosphere.locator('img.atmosphere-image').first();
    await expect.poll(async () => painting.evaluate(image => {
      const img = image as HTMLImageElement;
      return img.complete && img.naturalWidth > 0;
    })).toBe(true);

    // Give timers, lazy imports, and any model warm-up a chance to escape.
    await page.waitForTimeout(3000);
    const webglCalls = await page.evaluate(() => (
      window as unknown as { __mvWebglCalls?: number }
    ).__mvWebglCalls ?? -1);
    expect(webglCalls).toBe(0);
    expect(observed.externalRequests).toEqual([]);
    expect(observed.errors).toEqual([]);
  });

  test('explicit full graphics stays local without local-AI opt-in', async ({ page, baseURL }) => {
    if (!baseURL) throw new Error('baseURL is required');
    const observed = observePage(page, new URL(baseURL).origin);
    await seedAtmosphere(page, { full: true });

    await page.goto('/');
    await page.getByRole('button', { name: /open editor/i }).first().click();
    await expect(page.locator('.viewer-main')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('html')).toHaveAttribute('data-atmosphere', 'fuji');

    const atmosphere = page.locator('.atmosphere-painting');
    await expect(atmosphere).not.toHaveClass(/atmosphere-lite/);
    await expect(page.locator('body')).not.toHaveClass(/mv-lite/);
    await expect(atmosphere.locator('.atmosphere-birds')).toHaveCount(1);
    await expect(atmosphere.locator('.atmosphere-cursor-canvas')).toHaveCount(1);

    // ML depth requests would fire as soon as the worker boots.
    await page.waitForTimeout(3500);
    expect(observed.externalRequests).toEqual([]);
    expect(observed.errors).toEqual([]);
  });
});

test.describe('atmosphere graphics on desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' });

  test('full graphics never downloads a depth model before local-AI opt-in', async ({ page, baseURL }) => {
    if (!baseURL) throw new Error('baseURL is required');
    const observed = observePage(page, new URL(baseURL).origin);
    await seedAtmosphere(page);

    await page.goto('/');
    await page.getByRole('button', { name: /open editor/i }).first().click();
    await expect(page.locator('.viewer-main')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('html')).toHaveAttribute('data-atmosphere', 'fuji');

    const atmosphere = page.locator('.atmosphere-painting');
    await expect(atmosphere).not.toHaveClass(/atmosphere-lite/);
    await expect(atmosphere.locator('.atmosphere-birds')).toHaveCount(1);

    await page.waitForTimeout(3500);
    expect(observed.externalRequests).toEqual([]);
    expect(observed.errors).toEqual([]);
  });
});
