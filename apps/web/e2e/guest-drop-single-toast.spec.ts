// SPDX-License-Identifier: Apache-2.0

import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { openWithFiles, revealSidebar } from './helpers';

// One drop must produce at most one markview:toast: the child handlers
// (CodeMirror image drop, sidebar/tab reorder targets) and the outer
// ViewerPage.handleDrop both sit in the same bubble path, so a drop that
// both children and parent process would compete for the single
// AutosaveWhisper pill. locator.drop() runs Playwright's full native
// drag lifecycle (dragenter → dragover → drop) with a real DataTransfer,
// unlike a bare drop dispatch that skips the enter/over phases.
const source = '# Intro\n\nHost text.';
const image = { name: 'pixel.gif', mimeType: 'image/gif', buffer: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64') };
const note = { name: 'dropped.md', mimeType: 'text/markdown', buffer: Buffer.from('IyBEcm9wcGVkCg==', 'base64') };
// Distinct from `note`: the host imports dropped.md BEFORE sharing, so the
// shared workspace legitimately contains it — the guest control must use a
// name the shared session never saw.
const guestNote = { name: 'guest-note.md', mimeType: 'text/markdown', buffer: Buffer.from('# guest note\n', 'utf8') };
const unsupported = { name: 'unsupported.txt', mimeType: 'text/plain', buffer: Buffer.from('bm90IG1hcmtkb3du', 'base64') };
const imageNotice = 'Images need a local workspace. Save a local copy to add images.';
const guestWarning = 'Files can’t be added to a shared session — ask the host to add them.';
const unsupportedWarning = 'Only markdown files (.md, .markdown) can be opened.';
const shownToast = '.mv-saved-whisper.mv-saved-whisper-show[role="status"]';

type ToastSink = { __mvToasts: string[] };

async function installRecorder(page: Page) {
  await page.evaluate(() => {
    const sink = window as unknown as ToastSink;
    sink.__mvToasts = [];
    window.addEventListener('markview:toast', (event) => {
      sink.__mvToasts.push((event as CustomEvent<{ message: string }>).detail.message);
    });
  });
}

/** Drain and return every toast recorded since the previous drain. */
async function takeToasts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sink = window as unknown as ToastSink;
    const messages = sink.__mvToasts ?? [];
    sink.__mvToasts = [];
    return messages;
  });
}

test('every drop in host and guest flows emits exactly one toast', async ({ context, page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await openWithFiles(page, [{ name: 'intro.md', content: source }]);
  await installRecorder(page);
  const hostApp = page.locator('.app');
  const overlay = page.locator('.viewer-drop-overlay');

  // Host control: a markdown drop imports silently (zero toasts).
  await hostApp.drop({ files: note });
  expect(await takeToasts(page)).toEqual([]);
  await expect(overlay).toHaveCount(0);
  await revealSidebar(page);
  await expect(page.locator('.sidebar-item', { hasText: 'dropped' })).toBeVisible();

  // Host control: an unsupported drop explains itself exactly once.
  await hostApp.drop({ files: unsupported });
  expect(await takeToasts(page)).toEqual([unsupportedWarning]);
  await expect(overlay).toHaveCount(0);
  await expect(page.locator(shownToast)).toHaveCount(1);
  await expect(page.locator(shownToast)).toHaveText(unsupportedWarning);

  // Host control: a URL-only drop falls back to no-op — no toast, no
  // navigation (the drop default would leave the app).
  const beforeUrl = page.url();
  await hostApp.drop({
    data: { 'text/plain': 'https://example.com/', 'text/uri-list': 'https://example.com/' },
  });
  expect(await takeToasts(page)).toEqual([]);
  await expect(overlay).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(page.url()).toBe(beforeUrl);
  await expect(page.locator('.app')).toBeVisible();

  // Full mounted guest flow: host shares, guest joins.
  await revealSidebar(page);
  await page.locator('.collab-share-btn').click();
  await page.locator('.collab-btn-primary').click();
  const urlBox = page.locator('.collab-share-url');
  await expect(urlBox).toBeVisible({ timeout: 20_000 });
  const shareUrl = (await urlBox.textContent())!.trim();
  await page.keyboard.press('Escape');

  const guest = await context.newPage();
  const guestOverlay = guest.locator('.viewer-drop-overlay');
  await guest.goto(shareUrl);
  await expect(guest.locator('.collab-dialog')).toBeVisible({ timeout: 20_000 });
  await guest.locator('.collab-input').fill('Guest');
  await guest.locator('.collab-btn-primary').click();
  await expect(guest.locator('.markdown-content').first()).toContainText('Host text.', { timeout: 30_000 });
  await installRecorder(guest);
  await takeToasts(guest); // drop any join-time announcements

  // Guest image drop on the editor: CodeMirror handles it (child) and the
  // outer ViewerPage drop handler must not emit a competing toast.
  await guest.keyboard.press('e');
  const editor = guest.locator('.editor-overlay .cm-content');
  await expect(editor).toBeVisible({ timeout: 30_000 });
  await editor.getByText('Host text.').click();
  await takeToasts(guest);
  await editor.drop({ files: image });
  expect(await takeToasts(guest)).toEqual([imageNotice]);
  await expect(guestOverlay).toHaveCount(0);
  await expect(guest.locator(shownToast)).toHaveCount(1);
  await expect(guest.locator(shownToast)).toHaveText(imageNotice);
  expect(await editor.evaluate((el) => Array.from(el.querySelectorAll('.cm-line'), (line) => line.textContent).join('\n'))).toBe(source);

  // Guest markdown drop outside the editor: exactly the guest warning.
  await guest.locator('.editor-close-btn').click();
  const guestApp = guest.locator('.app');
  await takeToasts(guest);
  await guestApp.drop({ files: guestNote });
  expect(await takeToasts(guest)).toEqual([guestWarning]);
  await expect(guestOverlay).toHaveCount(0);
  await expect(guest.locator(shownToast)).toHaveCount(1);
  await expect(guest.locator(shownToast)).toHaveText(guestWarning);
  await revealSidebar(guest);
  await expect(guest.locator('.sidebar-nav')).not.toContainText('guest-note');
});
