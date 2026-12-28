// SPDX-License-Identifier: Apache-2.0

import { readFile } from 'node:fs/promises';
import { test, expect } from './fixtures';
import { clickOverflowItem, openWithFiles } from './helpers';

const formats = [
  { button: /Download as PDF/, ext: 'pdf' },
  { button: /Download as Word/, ext: 'docx' },
  { button: /Download as PowerPoint/, ext: 'pptx' },
  { button: /Download as PNG/, ext: 'png' },
  { button: /Download as SVG/, ext: 'svg' },
  { button: /Download as RST/, ext: 'rst', text: true },
  { button: /Download as AsciiDoc/, ext: 'adoc', text: true },
] as const;

for (const fmt of formats) {
  test(`${fmt.ext} export uses clean filename for .markdown input`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await openWithFiles(page, [
      { name: 'guide.markdown', content: '# Long extension\n\nLong extension body.' },
    ]);
    await clickOverflowItem(page, 'Export…');
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30_000 }),
      page.getByRole('button', { name: fmt.button }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`guide.${fmt.ext}`);
    if ('text' in fmt && fmt.text) {
      const body = await readFile(await download.path(), 'utf8');
      expect(body).toContain('Long extension body.');
      expect(body).not.toMatch(/\.markdown/i);
    }
  });

  test(`${fmt.ext} export keeps clean filename for .md input`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await openWithFiles(page, [
      { name: 'normal.md', content: '# Normal extension\n\nNormal body.' },
    ]);
    await clickOverflowItem(page, 'Export…');
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30_000 }),
      page.getByRole('button', { name: fmt.button }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`normal.${fmt.ext}`);
  });
}

test('Download .md preserves the original .markdown filename', async ({ page }) => {
  await page.goto('/');
  await openWithFiles(page, [
    { name: 'keep.markdown', content: '# Keep extension\n\nBody.' },
  ]);
  await clickOverflowItem(page, 'Export…');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20_000 }),
    page.getByRole('button', { name: /Download .md/ }).click(),
  ]);
  // Markdown download keeps the original filename (no forced extension change).
  expect(download.suggestedFilename()).toBe('keep.markdown');
  const body = await readFile(await download.path(), 'utf8');
  expect(body).toContain('Body.');
});
