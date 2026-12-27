// SPDX-License-Identifier: Apache-2.0

import { test, expect } from './fixtures';
import { openWithFiles, revealSidebar } from './helpers';

test('a workspace selected during a native file transition keeps its reader and scroll', async ({ page }) => {
  test.setTimeout(75_000);
  await page.addInitScript(() => localStorage.setItem('markview-atmosphere', 'none'));
  await page.goto('/');
  await openWithFiles(page, [
    { name: 'source.md', content: '# Source\n\nSource workspace starting document.' },
    { name: 'queued.md', content: '# Queued\n\nQueued source document.\n\n' + 'A paragraph for a saved scroll fixture.\n\n'.repeat(70) },
  ]);
  await page.goto('/?home=1');
  await openWithFiles(page, [{
    name: 'destination.md',
    content: '# Destination\n\nDestination workspace document.\n\n' + 'A destination paragraph that can scroll.\n\n'.repeat(70),
  }]);

  const reader = page.locator('.markdown-content').first();
  const source = page.getByRole('tab', { name: /source/i });
  const destination = page.getByRole('tab', { name: /destination/i });
  const file = (name: string) => page.locator('.sidebar-item', { hasText: name });
  const select = async (name: string) => {
    await file(name).evaluate((el: HTMLElement) => el.click());
  };
  const y = () => page.evaluate(() => Math.round(window.scrollY));

  await source.evaluate((el: HTMLElement) => el.click());
  await expect(source).toHaveAttribute('aria-selected', 'true');
  await expect(reader).toContainText('Queued source document.');
  await revealSidebar(page);
  await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
  await expect.poll(y).toBe(900);
  await select('source');
  await expect(reader).toContainText('Source workspace starting document.');
  await expect.poll(y).toBe(0);

  await destination.evaluate((tab: HTMLElement) => {
    const nativeStart = document.startViewTransition?.bind(document);
    if (!nativeStart) throw new Error('Requires native view transitions');
    const prior = Object.getOwnPropertyDescriptor(document, 'startViewTransition');
    const root = document.documentElement;
    const trace: string[] = [];
    const mark = (label: string) => {
      trace.push(label);
      root.dataset.workspaceSwitchTrace = JSON.stringify(trace);
    };
    const state = () => {
      const workspace = document.querySelector('.workspace-tab-active .workspace-tab-title')?.textContent ?? '(no workspace)';
      const file = document.querySelector('.sidebar-item-active .sidebar-item-name')?.textContent ?? '(no active row)';
      const readerTitle = document.querySelector('.markdown-content h1')?.textContent ?? '(no reader heading)';
      return `${workspace}/${file}@${Math.round(window.scrollY)} [${readerTitle}]`;
    };
    const nativeScroll = window.scrollTo;
    Object.defineProperty(window, 'scrollTo', {
      configurable: true,
      value: (...args: unknown[]) => {
        const top = (args[0] as ScrollToOptions | undefined)?.top ?? args[1];
        mark(`scroll:${top} on ${state()}`);
        Reflect.apply(nativeScroll, window, args);
      },
    });
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: (commit: () => void) => {
        if (prior) Object.defineProperty(document, 'startViewTransition', prior);
        else Reflect.deleteProperty(document, 'startViewTransition');
        mark(`start:${state()}`);
        // Start the second user action at the overlap, but leave the
        // native callback and IndexedDB operations in browser order.
        const transition = nativeStart(() => {
          mark(`commit:${state()}`);
          commit();
        });
        queueMicrotask(() => {
          mark(`select-destination:${state()}`);
          tab.click();
        });
        const finish = (label: string) => {
          mark(`${label}:${state()}`);
          root.dataset.workspaceSwitchSettled = label;
        };
        void transition.finished.then(() => finish('finished'), () => finish('rejected'));
        return transition;
      },
    });
  });

  try {
    await select('queued');
    await expect(destination).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-workspace-switch-settled', 'finished');
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    await expect.soft(page.locator('.sidebar-item-active')).toContainText('destination');
    await expect.soft(reader).toContainText('Destination workspace document.');
    await expect.soft.poll(y).toBe(0);
    const trace = await page.locator('html').getAttribute('data-workspace-switch-trace');
    expect(trace).not.toContain('"scroll:900 on ');
  } finally {
    const trace = await page.locator('html').getAttribute('data-workspace-switch-trace');
    console.log(`Native workspace switch trace: ${trace}`);
  }
});
