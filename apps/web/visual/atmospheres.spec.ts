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
    await expect(page.locator('.viewer-main')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('html')).toHaveAttribute('data-atmosphere', item.id);
    if (item.id !== 'none') {
      await expect(page.locator('.atmosphere-credit-detail').first()).toHaveText(item.credit);
      await expect(page.locator('.atmosphere-painting')).not.toHaveClass(/atmosphere-swapping/);
    }
    await page.evaluate(async () => { await document.fonts.ready; });
    await expect(page.locator('.content-loading')).toHaveCount(0);
    const screenshot = await page.screenshot({ animations: 'disabled', path: info.outputPath('viewport.png') });
    await info.attach('viewport', { body: screenshot, contentType: 'image/png' });
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      offenders: Array.from(document.querySelectorAll('body *')).map(el => {
        const rect = el.getBoundingClientRect();
        return { tag: el.tagName, className: el.getAttribute('class'), left: rect.left, right: rect.right, position: getComputedStyle(el).position };
      }).filter(el => el.right > innerWidth + 1 && el.left >= 0).sort((a, b) => b.right - a.right).slice(0, 80),
    }));
    if (layout.overflow > 1) {
      const experiments = await page.evaluate(() => {
        const root = document.documentElement;
        const measure = () => root.scrollWidth - innerWidth;
        const baseline = measure();
        const results = [];
        const candidates = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter(el => el instanceof HTMLElement && (el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > innerWidth + 1));
        for (const el of candidates.slice(0, 250)) {
          const previous = el.getAttribute('style');
          const rect = el.getBoundingClientRect();
          const computed = getComputedStyle(el);
          const details = { tag: el.tagName, className: el.className, right: rect.right, width: rect.width, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, position: computed.position, overflowX: computed.overflowX };
          for (const [property, value] of [['display', 'none'], ['min-width', '0'], ['max-width', '100%'], ['transform', 'none'], ['overflow-x', 'clip']]) {
            el.style.setProperty(property, value, 'important');
            const overflow = measure();
            if (previous === null) el.removeAttribute('style'); else el.setAttribute('style', previous);
            if (overflow < baseline) results.push({ ...details, property, value, overflow });
          }
        }
        const content = document.querySelector('.viewer-content');
        const descendants = content ? Array.from(content.querySelectorAll('*')) : [];
        for (const el of descendants.slice(0, 500)) {
          const previous = el.getAttribute('style');
          el.setAttribute('style', (previous ?? '') + ';display:none!important');
          const overflow = measure();
          if (previous === null) el.removeAttribute('style'); else el.setAttribute('style', previous);
          if (overflow < baseline) results.push({ tag: el.tagName, className: el.getAttribute('class') ?? '', right: el.getBoundingClientRect().right, width: el.getBoundingClientRect().width, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, position: getComputedStyle(el).position, overflowX: getComputedStyle(el).overflowX, property: 'descendant-display', value: 'none', overflow });
        }
        const probe = document.createElement('style');
        document.head.append(probe);
        const pseudo = [];
        for (const selector of ['.viewer-content', '.viewer-content *']) {
          for (const part of ['::before', '::after']) {
            probe.textContent = selector + part + ' { content: none !important; display: none !important; }';
            pseudo.push({ selector, part, overflow: measure() });
          }
        }
        probe.remove();
        console.warn('PSEUDO_EXPERIMENTS ' + JSON.stringify(pseudo));
        return { baseline, candidates: candidates.length, results: results.sort((a,b) => a.overflow-b.overflow).slice(0,30) };
      });
      await info.attach('overflow-experiments', { body: JSON.stringify(experiments, null, 2), contentType: 'application/json' });
      console.warn('OVERFLOW_EXPERIMENTS ' + JSON.stringify(experiments));
    }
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
