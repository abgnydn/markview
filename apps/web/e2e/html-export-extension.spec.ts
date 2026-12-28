// SPDX-License-Identifier: Apache-2.0

import { readFile } from 'node:fs/promises';
import { test, expect } from './fixtures';
import { clickOverflowItem, openWithFiles } from './helpers';

test('HTML export uses .html filename and clean title for .markdown input', async ({ page }) => {
  await page.goto('/');
  await openWithFiles(page, [
    { name: 'guide.markdown', content: '# Long extension\n\nLong extension body.' },
  ]);
  await clickOverflowItem(page, 'Export…');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20_000 }),
    page.getByRole('button', { name: /Download as HTML/ }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('guide.html');
  const html = await readFile(await download.path(), 'utf8');
  expect(html).toContain('<!DOCTYPE html>');
  expect(html).toContain('Long extension body.');
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
  expect(title).toBe('guide — MarkView');
  expect(title).not.toMatch(/\.markdown/i);
});

test('HTML export keeps .html filename and clean title for .md input', async ({ page }) => {
  await page.goto('/');
  await openWithFiles(page, [
    { name: 'normal.md', content: '# Normal extension\n\nNormal body.' },
  ]);
  await clickOverflowItem(page, 'Export…');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20_000 }),
    page.getByRole('button', { name: /Download as HTML/ }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('normal.html');
  const html = await readFile(await download.path(), 'utf8');
  expect(html).toContain('<!DOCTYPE html>');
  expect(html).toContain('Normal body.');
  expect(html).toContain('<title>normal — MarkView</title>');
});
