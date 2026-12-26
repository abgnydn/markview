// SPDX-License-Identifier: Apache-2.0

import { test, expect } from './fixtures';
import { openWithFiles, revealSidebar } from './helpers';

test('a queued host file switch preserves an edit already synced to its reader', async ({ context, page }) => {
  test.setTimeout(75_000);
  await page.addInitScript(() => localStorage.setItem('markview-atmosphere', 'none'));
  await page.goto('/');
  await openWithFiles(page, [
    { name: 'intro.md', content: '# Intro\n\nOriginal host paragraph.' },
    { name: 'other.md', content: '# Other\n\nOther file paragraph.' },
  ]);
  const hostReader = page.locator('.markdown-content').first();
  await expect(hostReader).toContainText('Original host paragraph.');
  const wordCount = page.locator('.toolbar-reading-stats .toolbar-stat').last();
  const originalWords = await wordCount.textContent();
  await revealSidebar(page);
  await page.locator('.collab-share-btn').click();
  await page.locator('.collab-btn-primary').click();
  const urlBox = page.locator('.collab-share-url');
  await expect(urlBox).toBeVisible({ timeout: 20_000 });
  const shareUrl = (await urlBox.textContent())!.trim();
  await page.keyboard.press('Escape');

  const guest = await context.newPage();
  await guest.goto(shareUrl);
  await expect(guest.locator('.collab-dialog')).toBeVisible({ timeout: 20_000 });
  await guest.locator('.collab-input').fill('Guest');
  await guest.locator('.collab-btn-primary').click();
  await expect(guest.locator('.markdown-content').first()).toContainText('Original host paragraph.', { timeout: 20_000 });
  await guest.keyboard.press('e');
  const guestEditor = guest.locator('.editor-overlay .cm-content');
  await expect(guestEditor).toContainText('Original host paragraph.');
  await guestEditor.getByText('Original host paragraph.').click();

  await revealSidebar(page);
  await page.evaluate(() => {
    if (typeof document.startViewTransition !== 'function') throw new Error('Requires the browser view-transition path');
    const original = Object.getOwnPropertyDescriptor(document, 'startViewTransition');
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: (commit: () => void) => {
        if (original) Object.defineProperty(document, 'startViewTransition', original);
        else Reflect.deleteProperty(document, 'startViewTransition');
        // The real file switch has already fetched the IndexedDB row when
        // it calls this API. Pause only its actual commit callback.
        document.addEventListener('markview:e2e-resume-file-switch', () => commit(), { once: true });
        document.documentElement.dataset.e2eFileSwitch = 'queued';
      },
    });
  });
  const intro = page.locator('.sidebar-item', { hasText: 'intro' });
  await intro.click();
  await expect(page.locator('html')).toHaveAttribute('data-e2e-file-switch', 'queued');

  const token = 'GUEST-FILE-SWITCH-TOKEN';
  await guest.keyboard.press('Control+End');
  await guest.keyboard.press('Enter');
  await guest.keyboard.press('Enter');
  await guest.keyboard.type(token);
  await expect(guestEditor).toContainText(token);
  // Wait for the real collaborative flush and Markdown render to finish;
  // seeing the edit here rules out missing input or missing delivery.
  await expect(hostReader).toContainText(token, { timeout: 15_000 });
  await expect(wordCount).not.toHaveText(originalWords!);
  const syncedWords = await wordCount.textContent();

  await page.evaluate(async () => {
    document.dispatchEvent(new Event('markview:e2e-resume-file-switch'));
    // Let the host render the resumed commit. The toolbar count is derived
    // directly from viewer source, not delayed by async Markdown rendering.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  await expect(wordCount).toHaveText(syncedWords!);
  await expect(hostReader).toContainText(token);
  await expect(hostReader).toContainText('Original host paragraph.');
  await expect(guestEditor).toContainText(token);

  await revealSidebar(page);
  await page.locator('.sidebar-item', { hasText: 'other' }).click();
  await expect(hostReader).toContainText('Other file paragraph.');
  await revealSidebar(page);
  await intro.click();
  await expect(hostReader).toContainText(token);
});
