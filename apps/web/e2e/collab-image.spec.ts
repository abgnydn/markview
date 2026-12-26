// SPDX-License-Identifier: Apache-2.0

import type { Locator } from '@playwright/test';
import { test, expect } from './fixtures';
import { openWithFiles, revealSidebar } from './helpers';

const source = '# Intro\n\nHost text.';
const image = {
  name: 'pixel.gif',
  type: 'image/gif',
  bytes: 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
};
const note = { name: 'dropped.md', type: 'text/markdown', bytes: 'IyBEcm9wcGVkCg==' };
const unsupported = { name: 'unsupported.txt', type: 'text/plain', bytes: 'bm90IG1hcmtkb3du' };
const imageNotice = 'Images need a local workspace. Save a local copy to add images.';
const guestWarning = 'Files can’t be added to a shared session — ask the host to add them.';
const unsupportedWarning = 'Only markdown files (.md, .markdown) can be opened.';
const shownToast = '.mv-saved-whisper.mv-saved-whisper-show[role="status"]';

type Transfer = {
  kind: 'dragenter' | 'drop' | 'paste';
  file?: typeof image;
  format?: 'text/plain' | 'text/html';
  text?: string;
};

function transfer(target: Locator, payload: Transfer) {
  return target.evaluate((el, { kind, file, format, text }) => {
    const data = new DataTransfer();
    if (file) {
      const bytes = Uint8Array.from(atob(file.bytes), (character) => character.charCodeAt(0));
      data.items.add(new File([bytes], file.name, { type: file.type }));
    }
    if (format && text) data.setData(format, text);
    const init = { bubbles: true, cancelable: true };
    const event = kind === 'paste'
      ? new ClipboardEvent(kind, { ...init, clipboardData: data })
      : new DragEvent(kind, { ...init, dataTransfer: data, clientX: -1, clientY: -1 });
    // Capture every toast emitted during dispatch, including any from
    // ancestor handlers. The tests separately assert the rendered status.
    const notices: string[] = [];
    const record = (e: Event) => notices.push((e as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener('markview:toast', record);
    try {
      const dispatched = el.dispatchEvent(event);
      return { prevented: event.defaultPrevented, dispatched, notices };
    } finally {
      window.removeEventListener('markview:toast', record);
    }
  }, payload);
}

function editorSource(editor: Locator) {
  return editor.evaluate((el) => Array.from(el.querySelectorAll('.cm-line'), (line) => line.textContent).join('\n'));
}

test('guest gets one visible image rejection per drop or paste, and can still paste text', async ({ context, page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await openWithFiles(page, [{ name: 'intro.md', content: source }]);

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
  await expect(guest.locator('.markdown-content').first()).toContainText('Host text.', { timeout: 30_000 });
  await guest.keyboard.press('e');
  const editor = guest.locator('.editor-overlay .cm-content');
  await expect(editor).toBeVisible({ timeout: 30_000 });
  await editor.getByText('Host text.').click();
  const beforeUrl = guest.url();
  expect(await editorSource(editor)).toBe(source);

  const toast = guest.locator(shownToast);
  for (const kind of ['drop', 'paste'] as const) {
    if (kind === 'paste') await expect(toast).toHaveCount(0);
    const result = await transfer(editor, { kind, file: image });
    expect.soft(result).toEqual({ prevented: true, dispatched: false, notices: [imageNotice] });
    await expect.soft(toast).toHaveText(imageNotice);
    await expect.soft(toast).toBeVisible();
    expect(guest.url()).toBe(beforeUrl);
    expect(await editorSource(editor)).toBe(source);
  }

  for (const [format, text, expected, file] of [
    ['text/plain', 'name\tcount\nAda\t2', '| Ada | 2 |', image],
    ['text/html', '<table><tr><th>name</th><th>count</th></tr><tr><td>Ben</td><td>3</td></tr></table>', '| Ben | 3 |', image],
    ['text/plain', 'Plain prose control.', 'Plain prose control.', undefined],
  ] as const) {
    await guest.keyboard.press('Control+End');
    await guest.keyboard.press('Enter');
    await guest.keyboard.press('Enter');
    const result = await transfer(editor, { kind: 'paste', format, text, file });
    expect(result.notices).toEqual([]);
    await expect(editor).toContainText(expected);
  }

  await guest.locator('.editor-close-btn').click();
  const outer = guest.locator('.app');
  await transfer(outer, { kind: 'dragenter', file: note });
  await expect(guest.locator('.viewer-drop-overlay')).toHaveCount(0);
  expect(await transfer(outer, { kind: 'drop', file: note })).toEqual({
    prevented: true, dispatched: false, notices: [guestWarning],
  });
  await expect(toast).toHaveText(guestWarning);
  await revealSidebar(guest);
  await expect(guest.locator('.sidebar-nav')).not.toContainText('dropped');
});

test('workspace editor stores one dropped image; outer drops still import or explain rejection', async ({ page }) => {
  await page.goto('/');
  await openWithFiles(page, [{ name: 'intro.md', content: source }]);
  await page.keyboard.press('e');
  const editor = page.locator('.editor-overlay .cm-content');
  await expect(editor).toBeVisible();
  expect(await editorSource(editor)).toBe(source);
  const overlay = page.locator('.viewer-drop-overlay');

  await transfer(editor, { kind: 'dragenter', file: image });
  await expect(overlay).toBeVisible();
  expect(await transfer(editor, { kind: 'drop', file: image })).toEqual({
    prevented: true, dispatched: false, notices: [],
  });
  await expect(overlay).toHaveCount(0);
  await expect(editor).toContainText('![pixel](asset:');
  const savedSource = await editorSource(editor);
  // This synthetic drop exercises ownership, not cursor placement.
  const reference = /!\[pixel\]\(asset:[a-f0-9]+\)/g;
  expect(savedSource.match(reference)).toHaveLength(1);
  expect(savedSource.replace(reference, '')).toBe(source);

  await page.locator('.editor-close-btn').click();
  const renderedImage = page.locator('.markdown-content img[alt="pixel"]');
  await expect(renderedImage).toHaveCount(1);
  await page.reload();
  await expect(renderedImage).toHaveCount(1);
  await expect(renderedImage).toHaveJSProperty('naturalWidth', 1);
  await page.keyboard.press('e');
  await expect(editor).toBeVisible();
  expect(await editorSource(editor)).toBe(savedSource);
  await page.locator('.editor-close-btn').click();

  const outer = page.locator('.app');
  await transfer(outer, { kind: 'dragenter', file: unsupported });
  await expect(overlay).toBeVisible();
  expect(await transfer(outer, { kind: 'drop', file: unsupported })).toEqual({
    prevented: true, dispatched: false, notices: [unsupportedWarning],
  });
  await expect(overlay).toHaveCount(0);
  await expect(page.locator(shownToast)).toHaveText(unsupportedWarning);

  await transfer(outer, { kind: 'dragenter', file: note });
  await expect(overlay).toBeVisible();
  expect(await transfer(outer, { kind: 'drop', file: note })).toEqual({
    prevented: true, dispatched: false, notices: [],
  });
  await expect(overlay).toHaveCount(0);
  await revealSidebar(page);
  await page.locator('.sidebar-item', { hasText: 'dropped' }).click();
  await expect(page.locator('.markdown-content').first()).toContainText('Dropped');
});
