import { test, expect, type Page } from './fixtures';
import { clickOverflowItem, openPresentation } from './helpers';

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

test.describe('atmosphere graphics on phones', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    colorScheme: 'dark',
    reducedMotion: 'no-preference',
  });

  test('skips the painting: no artwork or audio fetch, WebGL or model download', async ({ page, baseURL }) => {
    if (!baseURL) throw new Error('baseURL is required');
    const observed = observePage(page, new URL(baseURL).origin);
    const atmosphereRequests: string[] = [];
    page.on('request', request => {
      try {
        if (new URL(request.url()).pathname.startsWith('/atmospheres/')) {
          atmosphereRequests.push(request.url());
        }
      } catch {
        // Ignore non-URL request identifiers.
      }
    });
    await seedAtmosphere(page);

    await page.goto('/');
    await page.getByRole('button', { name: /open editor/i }).first().click();
    await expect(page.locator('.viewer-main')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('html')).toHaveAttribute('data-atmosphere', 'fuji');

    // At phone widths the reading paper spans the viewport, so the painting
    // is intentionally not mounted (viewer-page.tsx): no artwork or ambient
    // audio under /atmospheres/ and no WebGL context should be created.
    await expect(page.locator('.atmosphere-painting')).toHaveCount(0);
    await expect(page.locator('.atmosphere')).toHaveCount(0);

    // Give timers, lazy imports, and any model warm-up a chance to escape.
    await page.waitForTimeout(3000);
    const webglCalls = await page.evaluate(() => (
      window as unknown as { __mvWebglCalls?: number }
    ).__mvWebglCalls ?? -1);
    expect(webglCalls).toBe(0);
    expect(atmosphereRequests).toEqual([]);
    expect(observed.externalRequests).toEqual([]);
    expect(observed.errors).toEqual([]);
  });
});

// Phone widths (<=768px) no longer mount PaintingAtmosphere, so the touch-only
// lite/full rendering paths are exercised on a tablet-width touch device.
test.describe('atmosphere graphics on touch-only tablets', () => {
  test.use({
    viewport: { width: 1024, height: 768 },
    deviceScaleFactor: 2,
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

test.describe('atmosphere pause behind overlays', () => {
  test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' });

  test('pauses the WebGL loops and CSS drift layers while editor or presentation covers the reader', async ({ page, baseURL }) => {
    test.setTimeout(180_000); // cold lazy editor/presentation chunks + software WebGL
    if (!baseURL) throw new Error('baseURL is required');
    await seedAtmosphere(page, { full: true });
    // Count WebGL draw calls issued by canvases inside .atmosphere.
    await page.addInitScript(() => {
      const state = window as unknown as { __atmDraws?: number };
      state.__atmDraws = 0;
      const count = (ctx: unknown) => {
        const canvas = (ctx as { canvas?: HTMLCanvasElement }).canvas;
        if (canvas?.closest?.('.atmosphere')) state.__atmDraws = (state.__atmDraws ?? 0) + 1;
      };
      const protos = [
        (window as unknown as { WebGLRenderingContext?: { prototype: object } }).WebGLRenderingContext?.prototype,
        (window as unknown as { WebGL2RenderingContext?: { prototype: object } }).WebGL2RenderingContext?.prototype,
      ].filter((p): p is object => Boolean(p));
      for (const proto of protos) {
        for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
          const original = (proto as Record<string, unknown>)[name];
          if (typeof original !== 'function') continue;
          (proto as Record<string, unknown>)[name] = function (this: unknown, ...args: unknown[]) {
            count(this);
            return (original as (...a: unknown[]) => unknown).apply(this, args);
          };
        }
      }
    });

    await page.goto('/');
    await page.getByRole('button', { name: /open editor/i }).first().click();
    await expect(page.locator('.viewer-main')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('html')).toHaveAttribute('data-atmosphere', 'fuji');
    const painting = page.locator('.atmosphere-painting');
    await expect(painting).not.toHaveClass(/atmosphere-paused/);
    await expect(painting.locator('.atmosphere-cursor-canvas')).toHaveCount(1);
    const bird = painting.locator('.atmosphere-bird').first();
    await expect(bird).toBeVisible();
    await expect.poll(async () => bird.evaluate((el) => getComputedStyle(el).animationPlayState), { timeout: 15000 }).toBe('running');

    const drawsOver = async (ms: number) => {
      await page.evaluate(() => { (window as unknown as { __atmDraws?: number }).__atmDraws = 0; });
      await page.waitForTimeout(ms);
      return page.evaluate(() => (window as unknown as { __atmDraws?: number }).__atmDraws ?? 0);
    };
    // Warm up the scene (texture/depth decode), then confirm the loops draw.
    await page.waitForTimeout(1500);
    await expect.poll(() => drawsOver(500), { timeout: 10000 }).toBeGreaterThan(0);

    // Editor overlay: frosted full-screen backdrop — painting must pause.
    await clickOverflowItem(page, 'Edit file');
    await expect(page.locator('.editor-overlay')).toBeVisible({ timeout: 15000 });
    await expect(painting).toHaveClass(/atmosphere-paused/);
    await expect.poll(async () => bird.evaluate((el) => getComputedStyle(el).animationPlayState), { timeout: 10000 }).toBe('paused');
    await page.waitForTimeout(300);
    expect(await drawsOver(700)).toBe(0);

    // Closing the editor resumes both the loops and the CSS drift.
    await page.locator('.editor-close-btn').click();
    await expect(page.locator('.editor-overlay')).toHaveCount(0);
    await expect(painting).not.toHaveClass(/atmosphere-paused/);
    await expect.poll(async () => bird.evaluate((el) => getComputedStyle(el).animationPlayState), { timeout: 15000 }).toBe('running');
    await expect.poll(() => drawsOver(500), { timeout: 10000 }).toBeGreaterThan(0);

    // Presentation overlay: opaque full-screen deck — pauses too.
    await openPresentation(page);
    await expect(painting).toHaveClass(/atmosphere-paused/);
    await page.waitForTimeout(300);
    expect(await drawsOver(700)).toBe(0);

    // Escape closes the deck (the exit button can sit under the stage).
    await page.keyboard.press('Escape');
    await expect(page.locator('.presentation-overlay')).toHaveCount(0);
    await expect(painting).not.toHaveClass(/atmosphere-paused/);
  });
});
