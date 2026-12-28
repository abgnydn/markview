// SPDX-License-Identifier: Apache-2.0

import { test, expect } from './fixtures';
import { openWithFiles, revealSidebar } from './helpers';

test.describe('collab guest UX', () => {
  test('guest sees shared actions, live editor status, and can save a copy without local workspace controls', async ({ context, page }) => {
    test.setTimeout(180_000);
    await page.goto('/');
    await openWithFiles(page, [
      { name: 'intro.md', content: '# Intro\n\nHost original text.' },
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
    await expect(guest.locator('.markdown-content').first()).toContainText('Host original text.', { timeout: 30_000 });

    // Guest gets shared search, but not local-workspace destructive/add controls.
    await guest.hover('.zen-zone-top');
    await expect(guest.locator('button[title="Search (⌘K)"]')).toBeVisible();
    await guest.locator('button[title="Search (⌘K)"]').click();
    await expect(guest.locator('.search-dialog')).toBeVisible({ timeout: 10_000 });
    await guest.keyboard.press('Escape');

    await guest.hover('.zen-zone-top');
    await guest.locator('button[title="More actions"]').click();
    await expect(guest.locator('.toolbar-overflow-item', { hasText: 'Clear all' })).toHaveCount(0);
    await expect(guest.locator('.toolbar-overflow-item', { hasText: 'Browse files' })).toHaveCount(0);
    await expect(guest.locator('.toolbar-overflow-item', { hasText: 'Compare diff' })).toHaveCount(0);

    // Guest editor shows live status and a real save-a-copy action (not a fake disabled Save).
    await guest.locator('.toolbar-overflow-item', { hasText: 'Edit file' }).click();
    await expect(guest.locator('.editor-collab-status')).toContainText('Live editing');
    await expect(guest.locator('.editor-save-btn').filter({ hasText: /^Save$/ })).toHaveCount(0);
    const saveCopy = guest.locator('.editor-save-btn', { hasText: 'Save a copy' });
    await expect(saveCopy).toBeVisible();
    await saveCopy.click();
    await expect(guest.locator('.editor-save-btn', { hasText: 'Saved copy' })).toBeVisible({ timeout: 10_000 });

    // After saving a copy, the guest is still in the shared session and must not gain local workspace controls.
    await guest.locator('.editor-close-btn').click();
    await expect(guest.locator('.editor-overlay')).toHaveCount(0);
    await guest.hover('.zen-zone-top');
    await expect(guest.locator('button[title="Search (⌘K)"]')).toBeVisible();
    await guest.locator('button[title="More actions"]').click();
    await expect(guest.locator('.toolbar-overflow-item', { hasText: 'Clear all' })).toHaveCount(0);
    await expect(guest.locator('.toolbar-overflow-item', { hasText: 'Browse files' })).toHaveCount(0);
  });
});
