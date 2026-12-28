// SPDX-License-Identifier: Apache-2.0

import { readFile } from 'node:fs/promises';
import { test, expect } from './fixtures';
import { openWithFiles, revealSidebar, clickOverflowItem } from './helpers';

test.describe('collab guest export transclusion', () => {
  test('guest rendered export expands shared transclusion while raw markdown download stays raw', async ({ context, page }) => {
    test.setTimeout(180_000);
    await page.goto('/');
    await openWithFiles(page, [
      { name: 'embeds.md', content: '# Embeds\n\n![[details]]' },
      { name: 'details.md', content: '# Details\n\nEmbedded body text.' },
    ]);

    await revealSidebar(page);
    await page.locator('.sidebar-item', { hasText: 'embeds' }).click();
    await expect(page.locator('.markdown-content').first()).toContainText('Embedded body text.', { timeout: 15_000 });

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
    await expect(guest.locator('.markdown-content').first()).toContainText('Embedded body text.', { timeout: 30_000 });

    // Raw markdown download keeps the source transclusion syntax.
    const openExport = async () => {
      await guest.keyboard.press('Escape');
      await expect(guest.locator('.toolbar-overflow-menu')).toHaveCount(0);
      await clickOverflowItem(guest, 'Export…');
    };
    await openExport();
    const [mdDownload] = await Promise.all([
      guest.waitForEvent('download', { timeout: 20_000 }),
      guest.locator('.export-dropdown-item', { hasText: 'Download .md' }).click(),
    ]);
    expect(mdDownload.suggestedFilename()).toBe('embeds.md');
    const rawMd = await readFile(await mdDownload.path(), 'utf8');
    expect(rawMd).toContain('![[details]]');
    expect(rawMd).not.toContain('Embedded body text.');

    // Rendered HTML export matches the on-screen document: embedded content, not raw syntax.
    await openExport();
    const [htmlDownload] = await Promise.all([
      guest.waitForEvent('download', { timeout: 30_000 }),
      guest.locator('.export-dropdown-item', { hasText: 'Download as HTML' }).click(),
    ]);
    expect(htmlDownload.suggestedFilename()).toBe('embeds.html');
    const html = await readFile(await htmlDownload.path(), 'utf8');
    expect(html).toContain('Embedded body text.');
    expect(html).not.toContain('![[details]]');
    expect(html).not.toContain('src="details.md"');
  });
});
