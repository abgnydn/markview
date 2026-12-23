import { test, expect } from '../e2e/fixtures';

test('responsive geometry properties atmosphere disclosure', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => localStorage.setItem('markview-atmosphere', 'fuji'));
  await page.goto('/');
  await page.locator('.ed-cta-primary').click();
  await expect(page.locator('.viewer-main')).toBeVisible({ timeout: 40000 });
  await expect(page.locator('html')).toHaveAttribute('data-atmosphere', 'fuji');
  await expect(page.locator('.content-loading')).toHaveCount(0, { timeout: 15000 });
  const toggle = page.getByRole('button', { name: 'Atmosphere controls' });
  const panel = page.locator('.mv-atm-panel');
  await expect(toggle).toBeVisible({ timeout: 15000 });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(panel).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeVisible();
  for (const button of await panel.getByRole('button').all()) {
    const box = await button.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(321);
    }
  }
  const wave = panel.getByRole('button', { name: /Wave ·/ });
  await wave.click();
  await expect(wave).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-atmosphere', 'wave');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(toggle).toBeFocused();
  await toggle.press('Enter');
  await expect(panel).toBeVisible();
  await page.mouse.click(160, 10);
  await expect(panel).toBeHidden();
});
