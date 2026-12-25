// SPDX-License-Identifier: Apache-2.0

import { test, expect } from './fixtures';
import { openWithFiles, revealSidebar } from './helpers';

// Shared-doc transclusion: `![[note]]` inside a shared doc must expand for
// guests from the shared workspace's synced files (the Y.Texts), not from
// the guest's local workspace.
test.describe('collab guest transclusion', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('guest renders ![[note]] from the shared files', async ({ context, page }) => {
    test.setTimeout(180_000);

    await openWithFiles(page, [
      { name: 'intro.md', content: '# Intro\n\nHost original text.' },
      { name: 'notes.md', content: '# Notes\n\nSecond shared file.\n\n![[intro]]' },
    ]);

    await revealSidebar(page);
    await page.locator('.sidebar-item', { hasText: 'notes' }).click();
    await expect(page.locator('.markdown-content').first()).toContainText('Second shared file.', { timeout: 15_000 });
    // Host expands the transclusion in its own reader.
    await expect(page.locator('.markdown-content').first()).toContainText('Host original text.', { timeout: 15_000 });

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

    await expect(guest.locator('.markdown-content').first()).toContainText('Second shared file.', { timeout: 30_000 });
    // The embedded note is expanded in the guest's view of the shared doc.
    await expect(guest.locator('.markdown-content').first()).toContainText('Host original text.', { timeout: 20_000 });

    await guest.close();
  });
});
