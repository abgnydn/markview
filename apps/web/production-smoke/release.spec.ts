import { test, expect } from '@playwright/test';

test('production landing and local reader are functional', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto('/');
  expect(response?.ok()).toBe(true);
  await expect(page.locator('.ed-hero h1')).toBeVisible();
  await page.getByRole('button', { name: /open editor/i }).first().click();
  await expect(page.locator('.viewer-main')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('.viewer-content .markdown-content').first()).toContainText(/\S/);
  await expect(page.locator('.content-loading')).toHaveCount(0);
  expect(errors).toEqual([]);
});
