// SPDX-License-Identifier: Apache-2.0

import { test, expect } from './fixtures';
import { revealSidebar } from './helpers';

test.describe('collab guest nested tree permissions', () => {
  test('guest sees nested shared files without local-only remove or drag controls', async ({ context, page }) => {
    test.setTimeout(180_000);

    // GitHub import is an accepted way nested filenames enter a workspace.
    const docs = new Map([
      ['guide.md', '# Guide\n\nGuide root page.'],
      ['docs/nested.md', '# Nested\n\nNested guide page.'],
    ]);
    await context.route(/^https:\/\/api\.github\.com\//, (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/repos/abgnydn/nested-tree/git/trees/main') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify({ tree: [...docs.keys()].map((path) => ({ path, type: 'blob' })) }),
        });
      }
      return route.abort();
    });
    await context.route(/^https:\/\/raw\.githubusercontent\.com\//, (route) => {
      const url = new URL(route.request().url());
      const prefix = '/abgnydn/nested-tree/main/';
      const content = url.pathname.startsWith(prefix)
        ? docs.get(decodeURIComponent(url.pathname.slice(prefix.length)))
        : undefined;
      if (content === undefined) return route.abort();
      return route.fulfill({
        status: 200,
        contentType: 'text/plain; charset=utf-8',
        headers: { 'access-control-allow-origin': '*' },
        body: content,
      });
    });

    await page.goto('/');
    await page.getByPlaceholder(/Paste GitHub URL/i).fill('github.com/abgnydn/nested-tree');
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await page.waitForSelector('.viewer-layout', { timeout: 15_000 });
    await expect(page.locator('.markdown-content').first()).toContainText('Nested guide page.', { timeout: 60_000 });

    // Host control: nested tree leaves do expose remove buttons for the owner.
    await revealSidebar(page);
    await expect(page.locator('.sidebar-nav .tree-children .sidebar-item-remove')).toHaveCount(1);
    await expect(page.locator('.sidebar-nav .sidebar-item-remove')).toHaveCount(2);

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
    await expect(guest.locator('.markdown-content').first()).toContainText('Nested guide page.', { timeout: 30_000 });

    await revealSidebar(guest);
    await expect(guest.locator('.sidebar-nav')).toContainText('docs');
    // Guests browse the shared nested tree read-only: no local remove button
    // and no draggable local-workspace payload.
    await expect(guest.locator('.sidebar-nav .sidebar-item-remove')).toHaveCount(0);
    await expect(guest.locator('.sidebar-nav .sidebar-item[draggable="true"]')).toHaveCount(0);

    // Shared nested navigation still works for the guest.
    await guest.locator('.sidebar-nav .sidebar-item[title="guide.md"]').click();
    await expect(guest.locator('.markdown-content').first()).toContainText('Guide root page.', { timeout: 15_000 });
  });
});
