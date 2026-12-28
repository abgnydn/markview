// SPDX-License-Identifier: Apache-2.0

import { test, expect } from './fixtures';
import { openWithFiles, revealSidebar } from './helpers';

test('internal markdown link resolves encoded spaces and mixed-case basenames', async ({ page }) => {
  await page.goto('/');
  await openWithFiles(page, [
    { name: 'index.md', content: '# Index\n\n[Open notes](My%20Notes.md)\n\n[Open project](project.md)' },
    { name: 'My Notes.md', content: '# My Notes\n\nNotes body.' },
    { name: 'Project.md', content: '# Project\n\nProject body.' },
  ]);

  const content = page.locator('.markdown-content').first();
  await expect(content).toContainText('Open notes');

  await content.getByRole('link', { name: 'Open notes', exact: true }).click();
  await expect(content).toContainText('Notes body.', { timeout: 10_000 });
  await revealSidebar(page);
  await expect(page.locator('.sidebar-item-active .sidebar-item-name')).toHaveText('My Notes');

  await page.locator('.sidebar-item', { hasText: 'index' }).click();
  await expect(content).toContainText('Open project');
  await content.getByRole('link', { name: 'Open project', exact: true }).click();
  await expect(content).toContainText('Project body.', { timeout: 10_000 });
});
