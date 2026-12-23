import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { openWithFiles, openPresentation } from './helpers';

// Golden path: markdown in → correct deck out. Pins the slide-splitting
// contract (see src/lib/markdown/slide-split.ts) end-to-end so the most
// common authoring conventions can't silently regress into a broken deck.
//
// Flow mirrors a real first session: land → "Open editor" → drag-drop a
// .md into the viewer → open the file → present.



test.describe('presentation golden path', () => {
  // Cold sessions compile Shiki/Mermaid WASM on the main thread before the
  // first render — the default 30s test timeout is not enough for that.
  test.beforeEach(() => test.setTimeout(120_000));

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('heading-structured markdown becomes one slide per h1/h2', async ({ page }) => {
    await openWithFiles(page, [{ name: 'deck.md', content: '# One\n\nalpha\n\n## Two\n\nbeta\n\n## Three\n\ngamma\n' }]);
    await openPresentation(page);

    await expect(page.locator('.presentation-counter')).toHaveText('1/3');
    const slide = page.locator('.presentation-stage .presentation-slide');
    await expect(slide.locator('h1')).toHaveText('One');

    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.presentation-counter')).toHaveText('2/3');
    await expect(slide.locator('h2')).toHaveText('Two');
  });

  test('--- separated markdown without headings becomes one slide per rule', async ({ page }) => {
    await openWithFiles(page, [{ name: 'hr-deck.md', content: 'first\n\n---\n\nsecond\n\n---\n\nthird\n' }]);
    await openPresentation(page);

    await expect(page.locator('.presentation-counter')).toHaveText('1/3');
    const slide = page.locator('.presentation-stage .presentation-slide');
    await expect(slide).toContainText('first');
    // The rule is a separator, not slide content
    await expect(slide.locator('hr')).toHaveCount(0);

    await page.keyboard.press('ArrowRight');
    await expect(slide).toContainText('second');
  });

  test('lead content before the first heading stays on that heading\'s slide', async ({ page }) => {
    await openWithFiles(page, [{ name: 'lead.md', content: 'intro line\n\n# Title\n\nbody\n\n# Next\n\nmore\n' }]);
    await openPresentation(page);

    await expect(page.locator('.presentation-counter')).toHaveText('1/2');
    const slide = page.locator('.presentation-stage .presentation-slide');
    await expect(slide.locator('h1')).toHaveText('Title');
    await expect(slide).toContainText('intro line');
  });

  test('idle chrome timer re-arms once per input burst instead of per mousemove', async ({ page }) => {
    await openWithFiles(page, [{ name: 'idle.md', content: '# One\n\nalpha\n\n## Two\n\nbeta\n' }]);
    await openPresentation(page);
    // Let the mount-time wake settle past the 250ms throttle window.
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      const state = window as unknown as { __idleArms?: number };
      state.__idleArms = 0;
      const orig = window.setTimeout;
      window.setTimeout = function (fn: TimerHandler, delay?: number, ...rest: unknown[]) {
        if (delay === 3500) state.__idleArms = (state.__idleArms ?? 0) + 1;
        return orig.call(window, fn, delay, ...rest);
      } as typeof window.setTimeout;
    });

    // 100 mousemove events in one burst must re-arm the 3.5s chrome-hide
    // timer once (the old handler cleared + recreated it per event).
    await page.evaluate(() => {
      for (let i = 0; i < 100; i++) window.dispatchEvent(new MouseEvent('mousemove'));
    });
    const burstArms = await page.evaluate(
      () => (window as unknown as { __idleArms?: number }).__idleArms ?? -1,
    );
    expect(burstArms).toBe(1);

    // Idle still hides the chrome 3.5s after the last input, and input wakes it.
    const overlay = page.locator('.presentation-overlay');
    await expect(overlay).toHaveClass(/chrome-hidden/, { timeout: 6000 });
    await page.evaluate(() => { window.dispatchEvent(new MouseEvent('mousemove')); });
    await expect(overlay).not.toHaveClass(/chrome-hidden/);
  });

  test('progress-bar hover preview coalesces mousemove bursts into one rect read', async ({ page }) => {
    await openWithFiles(page, [{ name: 'peek.md', content: '# One\n\nalpha\n\n## Two\n\nbeta\n\n## Three\n\ngamma\n' }]);
    await openPresentation(page);
    await page.evaluate(() => {
      const state = window as unknown as { __barRects?: number };
      state.__barRects = 0;
      const orig = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = function (this: Element) {
        if (this.classList.contains('presentation-progress')) state.__barRects = (state.__barRects ?? 0) + 1;
        return orig.call(this);
      };
    });

    // 100 mousemove events along the bar in one task: the old handler read the
    // bar rect (and re-rendered) per event; now one rAF reads it once.
    await page.evaluate(() => {
      const bar = document.querySelector('.presentation-progress') as HTMLElement;
      for (let i = 0; i < 100; i++) {
        bar.dispatchEvent(new MouseEvent('mousemove', {
          bubbles: true,
          clientX: (window.innerWidth * (i + 1)) / 101,
          clientY: 2,
        }));
      }
    });
    await expect(page.locator('.presentation-hoverpeek')).toBeVisible();
    expect(await page.evaluate(
      () => (window as unknown as { __barRects?: number }).__barRects ?? -1,
    )).toBe(1);

    // Leaving the bar clears the peek.
    await page.evaluate(() => {
      const bar = document.querySelector('.presentation-progress') as HTMLElement;
      bar.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
    });
    await expect(page.locator('.presentation-hoverpeek')).toHaveCount(0);
  });
});
