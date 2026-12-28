// SPDX-License-Identifier: Apache-2.0

import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { test, expect } from './fixtures';
import { clickOverflowItem, openWithFiles } from './helpers';

test('static-site download makes HTML pages and links for both Markdown extensions', async ({ page }) => {
  await page.goto('/');
  const markers = ['Long extension guide.', 'Short extension guide.', 'Uppercase extension appendix.'];
  await openWithFiles(page, [
    { name: 'guide.markdown', content: `# Long extension\n\n${markers[0]}` },
    { name: 'guide.md', content: `# Short extension\n\n${markers[1]}` },
    { name: 'appendix.MARKDOWN', content: `# Uppercase extension\n\n${markers[2]}` },
  ]);
  await clickOverflowItem(page, 'Export…');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20_000 }),
    page.getByRole('button', { name: /Export as Static Site/ }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/-site\.zip$/);

  const zip = await JSZip.loadAsync(await readFile(await download.path()));
  const entries = new Map<string, string>();
  for (const entry of Object.values(zip.files)) {
    if (!entry.dir) entries.set(entry.name.split('/').at(-1)!, await entry.async('string'));
  }
  const expectedPages = ['appendix.html', 'guide (2).html', 'guide.html'];
  expect.soft([...entries.keys()].sort()).toEqual([...expectedPages, 'index.html', 'style.css'].sort());

  const index = entries.get('index.html') ?? '';
  const redirect = decodeURI(index.match(/content="0;url=([^"]+)"/)?.[1] ?? '');
  expect.soft(expectedPages).toContain(redirect);
  expect(entries.has(redirect)).toBe(true);
  expect(entries.get('style.css')).toContain('.sidebar');

  const pages = [...entries].filter(([name]) => name !== 'index.html' && name !== 'style.css');
  expect(pages).toHaveLength(markers.length);
  for (const marker of markers) {
    expect(pages.filter(([, html]) => html.includes(marker))).toHaveLength(1);
  }
  for (const [name, html] of pages) {
    expect(html).toContain('<!DOCTYPE html>');
    const nav = html.match(/<nav>([\s\S]*?)<\/nav>/)?.[1] ?? '';
    const hrefs = [...nav.matchAll(/href="([^"]+)"/g)].map((match) => decodeURI(match[1]));
    expect.soft(hrefs.sort(), `Navigation in ${name}`).toEqual(expectedPages);
    expect(hrefs.every((href) => entries.has(href))).toBe(true);
    const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
    expect.soft(title, `title in ${name}`).not.toMatch(/\.markdown/i);
    expect.soft(nav, `nav labels in ${name}`).not.toMatch(/\.markdown/i);
  }
});
