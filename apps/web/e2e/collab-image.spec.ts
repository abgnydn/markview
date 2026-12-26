// SPDX-License-Identifier: Apache-2.0

import { test, expect } from './fixtures';
import { openWithFiles, revealSidebar } from './helpers';

test.describe('collab image handling', () => {
  test('guest editor drop of image is handled (no navigation/default)', async ({ context, page }) => {
    test.setTimeout(180_000);
    await page.goto('/');

    await openWithFiles(page, [
      { name: 'intro.md', content: '# Intro\n\nHost text.' },
    ]);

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
    await expect(guest.locator('.viewer-layout')).toBeVisible({ timeout: 30_000 });

    await guest.keyboard.press('e');
    await expect(guest.locator('.editor-overlay')).toBeVisible({ timeout: 30_000 });

    const beforeUrl = guest.url();
    await guest.locator('.cm-content').evaluate((el) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'pic.png', { type: 'image/png' }));
      el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    });

    // Editor stays mounted and page does not navigate away.
    await expect(guest.locator('.editor-overlay')).toBeVisible();
    expect(guest.url()).toBe(beforeUrl);
  });
});
