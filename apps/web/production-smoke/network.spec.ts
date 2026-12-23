import { test, expect, type Page } from '@playwright/test';

const MARKETING_BEACON_ORIGINS = new Set([
  'https://static.cloudflareinsights.com',
  'https://cloudflareinsights.com',
]);

function normalizedOrigin(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.origin : null;
  } catch {
    return null;
  }
}

function observeProductionPage(page: Page, appOrigin: string) {
  const errors: string[] = [];
  const externalRequests: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const origin = normalizedOrigin(request.url());
    if (origin && origin !== appOrigin) externalRequests.push(request.url());
  });
  return {
    errors,
    unexpectedExternal: () => externalRequests.filter(url => {
      const origin = normalizedOrigin(url);
      return !origin || !MARKETING_BEACON_ORIGINS.has(origin);
    }),
  };
}

test('production release revision and security headers are served', async ({ request }) => {
  const revisionResponse = await request.get('/release-revision.txt', {
    headers: { 'Cache-Control': 'no-cache' },
  });
  expect(revisionResponse.ok()).toBe(true);
  const revision = (await revisionResponse.text()).trim();
  expect(revision).toMatch(/^[0-9a-f]{40}$/);
  const expectedRevision = process.env.EXPECTED_REVISION?.trim();
  if (expectedRevision) expect(revision).toBe(expectedRevision);

  const documentResponse = await request.get('/', { headers: { 'Cache-Control': 'no-cache' } });
  expect(documentResponse.ok()).toBe(true);
  expect(documentResponse.headers()['content-type']).toContain('text/html');
  expect(documentResponse.headers()['content-security-policy']).toContain("default-src 'self'");
  expect(documentResponse.headers()['content-security-policy']).toContain("object-src 'none'");
  expect(documentResponse.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(documentResponse.headers()['x-content-type-options']).toBe('nosniff');
  expect(documentResponse.headers()['x-frame-options']).toBe('DENY');
  expect(documentResponse.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');

  const paintingResponse = await request.get('/atmospheres/fuji-hokusai.webp');
  expect(paintingResponse.ok()).toBe(true);
  expect(paintingResponse.headers()['content-type']).toContain('image/webp');
});

test('production landing and reader use first-party network resources only', async ({ page, baseURL }) => {
  if (!baseURL) throw new Error('Production baseURL is required');
  const appOrigin = new URL(baseURL).origin;
  const errors: string[] = [];
  const failedRequests: string[] = [];
  const badResponses: string[] = [];
  const externalRequests: string[] = [];
  const requestsAfterLeavingLanding: string[] = [];
  let inReader = false;

  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const url = request.url();
    const origin = normalizedOrigin(url);
    if (origin && origin !== appOrigin) {
      externalRequests.push(url);
      if (inReader) requestsAfterLeavingLanding.push(url);
    }
  });
  page.on('requestfailed', request => {
    failedRequests.push(`${request.method()} ${request.url()} — ${request.failure()?.errorText ?? 'unknown error'}`);
  });
  page.on('response', response => {
    if (normalizedOrigin(response.url()) === appOrigin && response.status() >= 400) {
      badResponses.push(`${response.status()} ${response.url()}`);
    }
  });

  const response = await page.goto('/', { waitUntil: 'networkidle' });
  expect(response?.ok()).toBe(true);
  await expect(page.locator('.ed-hero h1')).toBeVisible();
  await page.getByRole('button', { name: /open editor/i }).first().click();
  inReader = true;
  await expect(page.locator('.viewer-main')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('.content-loading')).toHaveCount(0);
  await expect(page.locator('.viewer-content .markdown-content').first()).toContainText(/\S/);
  await page.evaluate(async () => { await document.fonts.ready; });

  const unexpectedExternal = externalRequests.filter(url => {
    const origin = normalizedOrigin(url);
    return !origin || !MARKETING_BEACON_ORIGINS.has(origin);
  });
  expect(unexpectedExternal, 'only same-origin resources and the optional marketing beacon are allowed').toEqual([]);
  // The editor/viewer must never load marketing or third-party resources.
  expect(requestsAfterLeavingLanding, 'editor and viewer must stay local-first').toEqual([]);
  expect(failedRequests).toEqual([]);
  expect(badResponses).toEqual([]);
  expect(errors).toEqual([]);
});

test('production reader loads painting assets from the app origin', async ({ page, baseURL }) => {
  if (!baseURL) throw new Error('Production baseURL is required');
  const appOrigin = new URL(baseURL).origin;
  const errors: string[] = [];
  const failedRequests: string[] = [];
  const paintingResponses: { url: string; status: number }[] = [];
  const externalRequests: string[] = [];

  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('markview-theme', 'dark');
    localStorage.setItem('markview-atmosphere', 'fuji');
    localStorage.setItem('markview-painting-tempo', 'manual');
    sessionStorage.setItem('markview-painting-fuji', '0');
  });
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const origin = normalizedOrigin(request.url());
    if (origin && origin !== appOrigin) externalRequests.push(request.url());
  });
  page.on('requestfailed', request => {
    failedRequests.push(`${request.method()} ${request.url()} — ${request.failure()?.errorText ?? 'unknown error'}`);
  });
  page.on('response', response => {
    if (new URL(response.url()).pathname.startsWith('/atmospheres/')) {
      paintingResponses.push({ url: response.url(), status: response.status() });
    }
  });

  const response = await page.goto('/');
  expect(response?.ok()).toBe(true);
  await page.getByRole('button', { name: /open editor/i }).first().click();
  await expect(page.locator('.viewer-main')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('html')).toHaveAttribute('data-atmosphere', 'fuji');
  await expect(page.locator('.atmosphere-credit-detail').first()).toBeVisible();
  const painting = page.locator('img.atmosphere-image').first();
  await expect(painting).toHaveAttribute('src', /\/atmospheres\/fuji-hokusai\.webp$/);
  await expect.poll(async () => painting.evaluate(image => {
    const element = image as HTMLImageElement;
    return element.complete && element.naturalWidth > 0;
  })).toBe(true);
  await expect(page.locator('.content-loading')).toHaveCount(0);

  expect(paintingResponses.some(item => item.url.endsWith('/atmospheres/fuji-hokusai.webp') && item.status === 200)).toBe(true);
  const unexpectedExternal = externalRequests.filter(url => {
    const origin = normalizedOrigin(url);
    return !origin || !MARKETING_BEACON_ORIGINS.has(origin);
  });
  expect(unexpectedExternal, 'only same-origin resources and the optional marketing beacon are allowed').toEqual([]);
  expect(failedRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test.describe('production phone atmosphere', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    colorScheme: 'dark',
    reducedMotion: 'no-preference',
  });

  test('production phone reader skips the occluded atmosphere painting', async ({ page, baseURL }) => {
    if (!baseURL) throw new Error('Production baseURL is required');
    const appOrigin = new URL(baseURL).origin;
    const observed = observeProductionPage(page, appOrigin);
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
    await page.addInitScript(() => {
      localStorage.setItem('markview-theme', 'dark');
      localStorage.setItem('markview-atmosphere', 'fuji');
      localStorage.setItem('markview-painting-tempo', 'manual');
      sessionStorage.setItem('markview-painting-fuji', '0');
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
    });

    const response = await page.goto('/');
    expect(response?.ok()).toBe(true);
    await page.getByRole('button', { name: /open editor/i }).first().click();
    await expect(page.locator('.viewer-main')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('html')).toHaveAttribute('data-atmosphere', 'fuji');
    // At phone widths the paper spans the viewport; the painting must not
    // mount or fetch artwork/audio there, while the palette attribute stays.
    const atmosphere = page.locator('.atmosphere-painting');
    await expect(atmosphere).toHaveCount(0);
    await expect(page.locator('.atmosphere')).toHaveCount(0);

    await page.waitForTimeout(3000);
    const webglCalls = await page.evaluate(() => (
      window as unknown as { __mvWebglCalls?: number }
    ).__mvWebglCalls ?? -1);
    expect(webglCalls).toBe(0);
    expect(atmosphereRequests).toEqual([]);
    expect(observed.unexpectedExternal(), 'the reader must not download model assets').toEqual([]);
    expect(observed.errors).toEqual([]);
  });
});

test.describe('production full desktop atmosphere', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('production full-graphics reader never downloads a depth model before local-AI opt-in', async ({ page, baseURL }) => {
    if (!baseURL) throw new Error('Production baseURL is required');
    const appOrigin = new URL(baseURL).origin;
    const observed = observeProductionPage(page, appOrigin);
    await page.addInitScript(() => {
      localStorage.setItem('markview-theme', 'dark');
      localStorage.setItem('markview-atmosphere', 'fuji');
      localStorage.setItem('markview-painting-tempo', 'manual');
      sessionStorage.setItem('markview-painting-fuji', '0');
    });

    const response = await page.goto('/');
    expect(response?.ok()).toBe(true);
    await page.getByRole('button', { name: /open editor/i }).first().click();
    await expect(page.locator('.viewer-main')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('html')).toHaveAttribute('data-atmosphere', 'fuji');
    const atmosphere = page.locator('.atmosphere-painting');
    await expect(atmosphere).not.toHaveClass(/atmosphere-lite/);
    await expect(atmosphere.locator('.atmosphere-birds')).toHaveCount(1);

    // An ungated ML depth worker would request Hugging Face right away.
    await page.waitForTimeout(3500);
    expect(observed.unexpectedExternal(), 'full graphics must keep model downloads opt-in').toEqual([]);
    expect(observed.errors).toEqual([]);
  });
});
