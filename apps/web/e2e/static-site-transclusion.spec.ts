// SPDX-License-Identifier: Apache-2.0

import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { test, expect } from './fixtures';
import { clickOverflowItem, openWithFiles } from './helpers';

test('static site export expands transcluded notes like the viewer', async ({ page }) => {
  await page.goto('/');
  await openWithFiles(page, [
    { name: 'outer.md', content: '# Outer\n\n![[inner]]' },
    { name: 'inner.md', content: '# Inner\n\nEmbedded static body.' },
  ]);

  await clickOverflowItem(page, 'Export…');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20_000 }),
    page.getByRole('button', { name: /Export as Static Site/ }).click(),
  ]);
  const zip = await JSZip.loadAsync(await readFile(await download.path()));
  const entries = new Map<string, string>();
  for (const entry of Object.values(zip.files)) {
    if (!entry.dir) entries.set(entry.name.split('/').at(-1)!, await entry.async('string'));
  }
  expect(entries.has('outer.html')).toBe(true);
  expect(entries.has('inner.html')).toBe(true);
  const outerHtml = entries.get('outer.html') ?? '';
  expect(outerHtml).toContain('Embedded static body.');
  expect(outerHtml).not.toContain('![[inner]]');
  expect(outerHtml).not.toContain('src="inner.md"');
});
