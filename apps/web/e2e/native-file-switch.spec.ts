// SPDX-License-Identifier: Apache-2.0

import { test, expect } from './fixtures';
import { openWithFiles, revealSidebar } from './helpers';

test('a superseded native file transition does not restore its scroll position', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => localStorage.setItem('markview-atmosphere', 'none'));
  await page.goto('/');
  const longDoc = (name: string) => Array.from(
    { length: 50 },
    (_, i) => `## ${name} ${i}\n\n${name} paragraph ${i} has space for the scroll fixture.\n\n`,
  ).join('');
  await openWithFiles(page, [
    { name: 'start.md', content: longDoc('Start') },
    { name: 'alpha.md', content: longDoc('Alpha') },
    { name: 'beta.md', content: longDoc('Beta') },
  ]);
  const paragraph = page.locator('.markdown-content p').first();
  await expect(paragraph).toContainText('has space for the scroll fixture.');
  await revealSidebar(page);
  const select = async (name: string) => {
    await page.locator('.sidebar-item', { hasText: name }).evaluate((el: HTMLElement) => el.click());
    await expect(paragraph).toContainText(`${name[0].toUpperCase()}${name.slice(1)} paragraph 0`);
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  };
  const y = () => page.evaluate(() => Math.round(window.scrollY));
  await select('start');
  await expect.poll(y).toBe(0);
  for (const [file, top] of [['alpha', 600], ['beta', 1400]] as const) {
    await select(file);
    await expect.poll(y).toBe(0);
    await page.evaluate((offset) => window.scrollTo({ top: offset, behavior: 'instant' }), top);
    await expect.poll(y).toBe(top);
    await select('start');
    await expect.poll(y).toBe(0);
  }

  await page.evaluate(() => {
    const nativeStart = document.startViewTransition?.bind(document);
    if (!nativeStart) throw new Error('Native view transitions are required for the diagnostic');
    const find = (name: string) => Array.from(document.querySelectorAll<HTMLElement>('.sidebar-item'))
      .find((el) => el.textContent?.trim().toLowerCase().startsWith(name));
    const alpha = find('alpha');
    const beta = find('beta');
    if (!alpha || !beta) throw new Error('Missing fixture sidebar entries');
    const root = document.documentElement;
    const trace: string[] = [];
    const mark = (label: string) => {
      trace.push(label);
      root.dataset.nativeSwitchTrace = JSON.stringify(trace);
    };
    const reader = () => document.querySelector('.markdown-content h2')?.textContent ?? '(empty)';
    let lastFrame = '';
    const sampleFrame = () => {
      const state = `${reader()}@${Math.round(window.scrollY)}`;
      if (state !== lastFrame) mark(`frame:${state}`);
      lastFrame = state;
      if (settled < 2) requestAnimationFrame(sampleFrame);
    };
    let id = 0;
    let settled = 0;
    const nativeScroll = window.scrollTo;
    Object.defineProperty(window, 'scrollTo', {
      configurable: true,
      value: (...args: unknown[]) => {
        const top = (args[0] as ScrollToOptions | undefined)?.top ?? args[1];
        mark(`scroll:${top} on ${reader()}`);
        Reflect.apply(nativeScroll, window, args);
      },
    });
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: (commit: () => void) => {
        const request = ++id;
        mark(`start:${request}`);
        // Delegate to the real API. Observe, but do not delay or reorder,
        // the native update callback or the application's scroll calls.
        const transition = nativeStart(() => {
          mark(`commit:${request}`);
          commit();
        });
        if (request === 1) queueMicrotask(() => {
          mark('select:beta');
          beta.click();
        });
        const done = (outcome: string) => {
          mark(`${outcome}:${request}`);
          root.dataset.nativeSwitchSettled = String(++settled);
        };
        void transition.finished.then(() => done('finish'), () => done('reject'));
        return transition;
      },
    });
    requestAnimationFrame(sampleFrame);
    alpha.click();
  });

  try {
    await expect(page.locator('html')).toHaveAttribute('data-native-switch-settled', '2');
    await expect(paragraph).toContainText('Beta paragraph 0');
    await expect.poll(y).toBe(1400);
    const trace = await page.locator('html').getAttribute('data-native-switch-trace');
    expect(trace).toContain('"start:2"');
    expect(trace).not.toContain('"reject:');
    expect(trace).toContain('"scroll:1400 on ');
    // The second selection must own the scroll, even if the first native
    // callback still runs. The initial non-overlapping switches are untraced.
    expect(trace).not.toContain('"scroll:600 on ');
  } finally {
    const trace = await page.locator('html').getAttribute('data-native-switch-trace');
    console.log(`Native file switch trace: ${trace}`);
  }
});
