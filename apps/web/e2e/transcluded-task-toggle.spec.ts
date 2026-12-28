// SPDX-License-Identifier: Apache-2.0

import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { openWithFiles, revealSidebar } from './helpers';

const OUTER = [
  '# Outer',
  '',
  '- [ ] Outer before',
  '',
  '![[inner]]',
  '',
  'After the embed.',
  '',
  '- [ ] Outer after',
  '',
].join('\n');

// No separating paragraph: the embedded note's task and the trailing outer
// task merge into one loose markdown list, whose checkboxes render inside
// <p> wrappers.
const LOOSE_OUTER = [
  '# Outer',
  '',
  '- [ ] Outer before',
  '',
  '![[inner]]',
  '',
  '- [ ] Outer after',
  '',
].join('\n');

const INNER = [
  '# Inner',
  '',
  '- [ ] Inner task',
  '',
].join('\n');

function taskCheckbox(page: Page, text: string) {
  return page
    .locator('.markdown-content li.task-list-item', { hasText: text })
    .locator('input[type="checkbox"]');
}

test.describe('task checkboxes inside transcluded notes', () => {
  test('local toggle updates the embedded note, not an outer task', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/');
    await openWithFiles(page, [
      { name: 'a-outer.md', content: OUTER },
      { name: 'inner.md', content: INNER },
    ]);
    await expect(page.locator('.markdown-content').first()).toContainText('Outer before', { timeout: 15_000 });
    await expect(taskCheckbox(page, 'Inner task')).toBeVisible({ timeout: 15_000 });

    await taskCheckbox(page, 'Inner task').click({ timeout: 10_000 });
    await page.waitForTimeout(1000);

    await expect(taskCheckbox(page, 'Outer before')).not.toBeChecked();
    await expect(taskCheckbox(page, 'Outer after')).not.toBeChecked();
    await expect(taskCheckbox(page, 'Inner task')).toBeChecked();

    // The embedded note's own source was persisted, not just the rendered DOM.
    await revealSidebar(page);
    await page.locator('.sidebar-nav .sidebar-item', { hasText: 'inner' }).click({ timeout: 10_000 });
    await expect(page.locator('.markdown-content').first()).toContainText('Inner task', { timeout: 15_000 });
    await expect(taskCheckbox(page, 'Inner task')).toBeChecked();

    // Re-open the outer note: the transclusion reflects the updated source.
    await revealSidebar(page);
    await page.locator('.sidebar-nav .sidebar-item', { hasText: 'a outer' }).click({ timeout: 10_000 });
    await expect(page.locator('.markdown-content').first()).toContainText('Inner task', { timeout: 15_000 });
    await expect(taskCheckbox(page, 'Outer before')).not.toBeChecked();
    await expect(taskCheckbox(page, 'Outer after')).not.toBeChecked();
    await expect(taskCheckbox(page, 'Inner task')).toBeChecked();
  });

  test('loose-list transcluded task stays interactive and toggles the embedded note', async ({ page }) => {
    await page.goto('/');
    await openWithFiles(page, [
      { name: 'a-outer.md', content: LOOSE_OUTER },
      { name: 'inner.md', content: INNER },
    ]);
    await expect(page.locator('.markdown-content').first()).toContainText('Outer before', { timeout: 15_000 });
    await expect(taskCheckbox(page, 'Inner task')).toBeVisible({ timeout: 15_000 });

    await taskCheckbox(page, 'Inner task').click({ timeout: 10_000 });
    await page.waitForTimeout(1000);

    await expect(taskCheckbox(page, 'Outer before')).not.toBeChecked();
    await expect(taskCheckbox(page, 'Outer after')).not.toBeChecked();
    await expect(taskCheckbox(page, 'Inner task')).toBeChecked();
  });

  test('guest toggle updates the shared embedded note, not the active outer file', async ({ context, page }) => {
    test.setTimeout(180_000);

    await page.goto('/');
    await openWithFiles(page, [
      { name: 'a-outer.md', content: OUTER },
      { name: 'inner.md', content: INNER },
    ]);
    await expect(page.locator('.markdown-content').first()).toContainText('Outer before', { timeout: 15_000 });
    await expect(taskCheckbox(page, 'Inner task')).toBeVisible({ timeout: 15_000 });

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
    await expect(guest.locator('.markdown-content').first()).toContainText('Outer before', { timeout: 30_000 });
    await expect(taskCheckbox(guest, 'Inner task')).toBeVisible({ timeout: 15_000 });

    await taskCheckbox(guest, 'Inner task').click({ timeout: 10_000 });
    await guest.waitForTimeout(1000);

    await expect(taskCheckbox(guest, 'Outer before')).not.toBeChecked();
    await expect(taskCheckbox(guest, 'Outer after')).not.toBeChecked();
    await expect(taskCheckbox(guest, 'Inner task')).toBeChecked();

    // Switching the guest to the embedded shared file reveals the shared edit.
    await revealSidebar(guest);
    await guest.locator('.sidebar-nav .sidebar-item', { hasText: 'inner' }).click({ timeout: 10_000 });
    await expect(guest.locator('.markdown-content').first()).toContainText('Inner task', { timeout: 15_000 });
    await expect(taskCheckbox(guest, 'Inner task')).toBeChecked();

    await guest.close();
  });
});
