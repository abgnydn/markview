// SPDX-License-Identifier: Apache-2.0

import { gzipSync } from 'node:zlib';
import { test, expect } from './fixtures';

function shareHash(content: string, title: string): string {
  const base64 = gzipSync(Buffer.from(content, 'utf8')).toString('base64url');
  const params = new URLSearchParams();
  params.set('md', base64);
  params.set('title', title);
  return `#${params.toString()}`;
}

test('shared .markdown title opens as a markdown file without double extension', async ({ page }) => {
  await page.goto(`/${shareHash('# Shared\n\nBody.', 'guide.markdown')}`);
  await page.waitForSelector('.viewer-layout', { timeout: 15_000 });
  await expect(page.locator('.markdown-content').first()).toContainText('Body.', { timeout: 60_000 });
  await expect(page.locator('.sidebar-item-active .sidebar-item-name')).toHaveText('guide');
  await expect(page.locator('.sidebar-item-active .sidebar-item-name')).not.toContainText('.markdown.md');
});

test('shared .md title keeps normal filename/display', async ({ page }) => {
  await page.goto(`/${shareHash('# Shared md\n\nBody md.', 'normal.md')}`);
  await page.waitForSelector('.viewer-layout', { timeout: 15_000 });
  await expect(page.locator('.markdown-content').first()).toContainText('Body md.', { timeout: 60_000 });
  await expect(page.locator('.sidebar-item-active .sidebar-item-name')).toHaveText('normal');
});
