// SPDX-License-Identifier: Apache-2.0

import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

const ROOM_URL = '/?room=mkv-css-probe';

async function expectCenteredInViewport(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  const viewport = page.viewportSize();
  expect(box, `${selector} bounding box`).not.toBeNull();
  expect(viewport, 'viewport').not.toBeNull();
  if (!box || !viewport) return;
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  expect(Math.abs(centerX - viewport.width / 2)).toBeLessThan(viewport.width * 0.2);
  expect(Math.abs(centerY - viewport.height / 2)).toBeLessThan(viewport.height * 0.2);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
}

for (const viewport of [
  { name: 'desktop', width: 1280, height: 720 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'mobile-320', width: 320, height: 640 },
]) {
  test(`cold join dialog is styled and usable on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto(ROOM_URL);

    const overlay = page.locator('.collab-dialog-overlay');
    const dialog = page.locator('.collab-dialog');
    const input = page.locator('.collab-input');
    const primary = page.locator('.collab-btn-primary');

    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await expect(overlay).toHaveCSS('position', 'fixed');
    await expect(overlay).toHaveCSS('display', 'flex');
    await expectCenteredInViewport(page, '.collab-dialog');

    // Styled (not browser defaults): dialog has paper background/radius, input has visible border/bg.
    const dialogStyles = await dialog.evaluate((el) => {
      const s = getComputedStyle(el);
      return { radius: parseFloat(s.borderRadius), bg: s.backgroundColor };
    });
    expect(dialogStyles.radius).toBeGreaterThan(10);
    expect(dialogStyles.bg).not.toBe('rgba(0, 0, 0, 0)');

    const inputStyles = await input.evaluate((el) => {
      const s = getComputedStyle(el);
      return { radius: parseFloat(s.borderRadius), borderWidth: parseFloat(s.borderTopWidth), bg: s.backgroundColor };
    });
    expect(inputStyles.radius).toBeGreaterThan(4);
    expect(inputStyles.borderWidth).toBeGreaterThan(0);
    expect(inputStyles.bg).not.toBe('rgba(0, 0, 0, 0)');

    const buttonStyles = await primary.evaluate((el) => {
      const s = getComputedStyle(el);
      return { radius: parseFloat(s.borderRadius), bg: s.backgroundColor, bgImage: s.backgroundImage };
    });
    expect(buttonStyles.radius).toBeGreaterThan(4);
    expect(buttonStyles.bgImage !== 'none' || buttonStyles.bg !== 'rgba(0, 0, 0, 0)').toBe(true);

    // Accessible focus: input receives focus and shows focus ring on keyboard use.
    await input.focus();
    await expect(input).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(primary).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(input).toBeFocused();
  });
}
