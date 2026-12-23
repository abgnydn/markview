import { test, expect } from '@playwright/test';
import { ATMOSPHERES } from '../src/components/atmosphere/atmospheres';

const sizes = [[320,568],[390,844],[430,932],[844,390],[768,1024],[1024,1366],[1280,800],[1440,900],[1920,1080],[3840,2160]];
const full = process.env.VISUAL_SCOPE === 'full';
const cases = [{ id: 'none', index: 0, key: 'none', credit: '' }, ...Object.values(ATMOSPHERES).flatMap(pack =>
  (full ? pack.paintings : pack.paintings.slice(0,1)).map((p,index) => ({ id: pack.id, index, key: p.key, credit: p.attributionDetail }))
)];

for (const [width,height] of sizes) for (const theme of ['light','dark'] as const) for (const item of cases) {
  test(`${width}x${height} ${theme} ${item.id} ${item.key}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.addInitScript(({theme,id,index}) => {
      localStorage.setItem('markview-theme', theme);
      localStorage.setItem('markview-atmosphere', id);
      localStorage.setItem('markview-painting-tempo', 'manual');
      sessionStorage.setItem('markview-painting-' + id, String(index));
    }, {theme,id:item.id,index:item.index});
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/');
    await page.getByRole('button', { name: /open editor/i }).first().click();
    // Cold lazy viewer chunk + Shiki/Mermaid init can exceed 5s under the
    // sharded full-audit load; give the boot and reveal checks room.
    await expect(page.locator('.viewer-main')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('html')).toHaveAttribute('data-atmosphere', item.id);
    if (item.id !== 'none') {
      if (width > 768) {
        await expect(page.locator('.atmosphere-credit-detail').first()).toHaveText(item.credit);
        await expect(page.locator('.atmosphere-painting')).not.toHaveClass(/atmosphere-swapping/);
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
    }), { timeout: 10000 }).toBe(true);
    const screenshot = await page.screenshot({ animations: 'disabled', path: info.outputPath('viewport.png') });
    await info.attach('viewport', { body: screenshot, contentType: 'image/png' });
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      offenders: Array.from(document.querySelectorAll('body *')).map(el => {
        const rect = el.getBoundingClientRect();
        return { tag: el.tagName, className: el.getAttribute('class'), left: rect.left, right: rect.right, position: getComputedStyle(el).position };
      }).filter(el => el.right > innerWidth + 1 && el.left >= 0).sort((a, b) => b.right - a.right).slice(0, 80),
    }));
    await info.attach('layout', { body: JSON.stringify(layout, null, 2), contentType: 'application/json' });
    if (item.id !== 'none' && width <= 600) {
      const toolbar = await page.locator('.mv-atm-dots').boundingBox();
      expect(toolbar).not.toBeNull();
      if (toolbar) {
        expect(toolbar.x).toBeGreaterThanOrEqual(0);
        expect(toolbar.x + toolbar.width).toBeLessThanOrEqual(width + 1);
      }
    }
    expect(layout.overflow, JSON.stringify(layout)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}
