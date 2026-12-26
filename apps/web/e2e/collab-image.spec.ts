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
    const dropResult = await guest.locator('.cm-content').evaluate((el) => {
      return new Promise<{ prevented: boolean; dispatchResult: boolean; toast: string | null }>((resolve) => {
        let toast: string | null = null;
        const onToast = (e: Event) => {
          toast = (e as CustomEvent<{ message?: string }>).detail?.message ?? null;
        };
        window.addEventListener('markview:toast', onToast as EventListener, { once: true });
        const dt = new DataTransfer();
        dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'pic.png', { type: 'image/png' }));
        const ev = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true });
        const dispatchResult = el.dispatchEvent(ev);
        setTimeout(() => {
          window.removeEventListener('markview:toast', onToast as EventListener);
          resolve({ prevented: ev.defaultPrevented, dispatchResult, toast });
        }, 300);
      });
    });
    expect(dropResult.prevented).toBe(true);
    expect(dropResult.dispatchResult).toBe(false);
    expect(dropResult.toast).toContain('Images need a local workspace.');
    await expect(guest.getByText('Images need a local workspace.')).toBeVisible({ timeout: 10_000 });
    await expect(guest.locator('.editor-overlay')).toBeVisible();
    expect(guest.url()).toBe(beforeUrl);

    // Image-only paste (no workspace): handled explicitly, document unchanged.
    await guest.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const pasteResult = await guest.locator('.cm-content').evaluate((el) => {
      return new Promise<{ prevented: boolean; dispatchResult: boolean; toast: string | null; text: string }>((resolve) => {
        let toast: string | null = null;
        const onToast = (e: Event) => {
          toast = (e as CustomEvent<{ message?: string }>).detail?.message ?? null;
        };
        window.addEventListener('markview:toast', onToast as EventListener, { once: true });
        const dt = new DataTransfer();
        dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'pic.png', { type: 'image/png' }));
        const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
        const dispatchResult = el.dispatchEvent(ev);
        setTimeout(() => {
          window.removeEventListener('markview:toast', onToast as EventListener);
          resolve({ prevented: ev.defaultPrevented, dispatchResult, toast, text: el.textContent || '' });
        }, 300);
      });
    });
    expect(pasteResult.prevented).toBe(true);
    expect(pasteResult.dispatchResult).toBe(false);
    expect(pasteResult.toast).toContain('Images need a local workspace.');
    expect(pasteResult.text).toContain('Host text.');
    expect(pasteResult.text).not.toContain('data:image');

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
