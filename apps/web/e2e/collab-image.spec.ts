// SPDX-License-Identifier: Apache-2.0

import { test, expect } from './fixtures';
import { openWithFiles, revealSidebar } from './helpers';

test.describe('collab image handling', () => {
  test('guest editor handles image-only drop/paste explicitly; mixed text still works', async ({ context, page }) => {
    test.setTimeout(180_000);
    await page.goto('/');

    await openWithFiles(page, [
      { name: 'intro.md', content: '# Intro\n\nHost text.\n\nPROSE' },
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
    await expect(guest.locator('.markdown-content').first()).toContainText('Host text.', { timeout: 30_000 });

    await guest.keyboard.press('e');
    await expect(guest.locator('.editor-overlay')).toBeVisible({ timeout: 30_000 });
    await guest.locator('.cm-content').getByText('Host text.').click();

    const beforeUrl = guest.url();

    // Image-only drop (no workspace): handled explicitly, no navigation.
    const dropPrevented = await guest.locator('.cm-content').evaluate((el) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'pic.png', { type: 'image/png' }));
      const ev = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true });
      const dispatchResult = el.dispatchEvent(ev);
      return { prevented: ev.defaultPrevented, dispatchResult };
    });
    expect(dropPrevented.prevented).toBe(true);
    expect(dropPrevented.dispatchResult).toBe(false);
    await expect(guest.locator('.editor-overlay')).toBeVisible();
    await expect(guest.getByText('Images need a local workspace.')).toBeVisible({ timeout: 10_000 });
    expect(guest.url()).toBe(beforeUrl);

    // Image-only paste (no workspace): handled explicitly, document unchanged.
    await guest.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const pastePrevented = await guest.locator('.cm-content').evaluate((el) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'pic.png', { type: 'image/png' }));
      const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      const dispatchResult = el.dispatchEvent(ev);
      return { prevented: ev.defaultPrevented, dispatchResult, text: el.textContent || '' };
    });
    expect(pastePrevented.prevented).toBe(true);
    expect(pastePrevented.dispatchResult).toBe(false);
    expect(pastePrevented.text).toContain('Host text.');
    expect(pastePrevented.text).not.toContain('data:image');

    // Mixed image+text payload: text must still be inserted (not swallowed).
    await guest.locator('.cm-content').getByText('Host text.').click();
    await guest.keyboard.press('End');
    await guest.keyboard.press('Enter');
    await guest.locator('.cm-content').evaluate((el) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'pic.png', { type: 'image/png' }));
      dt.setData('text/plain', 'name\tcount\nAda\t2');
      const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
    });
    await expect(guest.locator('.cm-content')).toContainText('| name | count |');
    await expect(guest.locator('.cm-content')).toContainText('| Ada | 2 |');
  });
});
