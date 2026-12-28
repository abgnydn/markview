// SPDX-License-Identifier: Apache-2.0

import { test, expect } from './fixtures';
import { revealSidebar } from './helpers';

test.describe('nested internal markdown links', () => {
  test('opens a nested file from a markdown link locally and in a shared session', async ({ context, page }) => {
    test.setTimeout(180_000);

    const docs = new Map([
      ['guide.md', '# Guide\n\n[Open nested](docs/nested.md)'],
      ['docs/nested.md', '# Nested\n\nNested target body.'],
    ]);
    await context.route(/^https:\/\/api\.github\.com\//, (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/repos/abgnydn/nested-links/git/trees/main') {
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
      const prefix = '/abgnydn/nested-links/main/';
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
    await page.getByPlaceholder(/Paste GitHub URL/i).fill('github.com/abgnydn/nested-links');
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await page.waitForSelector('.viewer-layout', { timeout: 15_000 });
    await expect(page.locator('.markdown-content').first()).toContainText('Nested target body.', { timeout: 60_000 });

    // Host opens guide.md and follows the nested link.
    await revealSidebar(page);
    await page.locator('.sidebar-nav .sidebar-item[title="guide.md"]').click();
    await expect(page.locator('.markdown-content').first()).toContainText('Open nested', { timeout: 15_000 });
    await page.locator('.markdown-content').first().getByRole('link', { name: 'Open nested' }).click();
    await expect(page.locator('.markdown-content').first()).toContainText('Nested target body.', { timeout: 15_000 });

    // Share while back on guide.md so the guest sees the link page.
    await revealSidebar(page);
    await page.locator('.sidebar-nav .sidebar-item[title="guide.md"]').click();
    await expect(page.locator('.markdown-content').first()).toContainText('Open nested', { timeout: 15_000 });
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
    await expect(guest.locator('.markdown-content').first()).toContainText('Open nested', { timeout: 30_000 });

    await guest.locator('.markdown-content').first().getByRole('link', { name: 'Open nested' }).click();
    await expect(guest.locator('.markdown-content').first()).toContainText('Nested target body.', { timeout: 15_000 });
  });
});
