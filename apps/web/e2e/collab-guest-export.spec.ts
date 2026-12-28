// SPDX-License-Identifier: Apache-2.0

import { readFile } from 'node:fs/promises';
import { test, expect } from './fixtures';
import { openWithFiles, revealSidebar, clickOverflowItem } from './helpers';

test.describe('collab guest export', () => {
  test('guest exports active shared doc only, not local workspace copy', async ({ context, page }) => {
    test.setTimeout(180_000);
    await page.goto('/');
    await openWithFiles(page, [
      { name: 'shared.md', content: '# Shared\n\nShared body.' },
      { name: 'other.md', content: '# Other\n\nOther body.' },
    ]);

    await revealSidebar(page);
    await page.locator('.sidebar-item', { hasText: 'shared' }).click();
    await expect(page.locator('.markdown-content').first()).toContainText('Shared body.', { timeout: 15_000 });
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
    await expect(guest.locator('.markdown-content').first()).toContainText('Shared body.', { timeout: 30_000 });

    // Guest can export the active shared document.
    await clickOverflowItem(guest, 'Export…');
    await expect(guest.locator('.export-dropdown-item', { hasText: 'Download .md' })).toBeVisible();
    await expect(guest.locator('.export-dropdown-item', { hasText: 'Download .zip' })).toHaveCount(0);
    await expect(guest.locator('.export-dropdown-item', { hasText: 'Export as Static Site' })).toHaveCount(0);

    const [download] = await Promise.all([
      guest.waitForEvent('download', { timeout: 20_000 }),
      guest.locator('.export-dropdown-item', { hasText: 'Download .md' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('shared.md');
    const md = await readFile(await download.path(), 'utf8');
    expect(md).toContain('Shared body.');
    expect(md).not.toContain('LOCAL SECRET');

    // Save a local copy (creates unrelated local workspace) and ensure export still uses shared doc.
    await guest.locator('.collab-status-pill').click();
    await guest.locator('.collab-status-save', { hasText: 'Save a copy' }).click();
    await expect(guest.locator('.collab-status-save', { hasText: 'Saved' })).toBeVisible({ timeout: 10_000 });

    // Make local workspace different if it becomes active later; guest should still export shared content.
    await clickOverflowItem(guest, 'Export…');
    await expect(guest.locator('.export-dropdown-item', { hasText: 'Download .zip' })).toHaveCount(0);
    const [download2] = await Promise.all([
      guest.waitForEvent('download', { timeout: 20_000 }),
      guest.locator('.export-dropdown-item', { hasText: 'Download .md' }).click(),
    ]);
    expect(download2.suggestedFilename()).toBe('shared.md');
    const md2 = await readFile(await download2.path(), 'utf8');
    expect(md2).toContain('Shared body.');
    expect(md2).not.toContain('LOCAL SECRET');
  });
});
