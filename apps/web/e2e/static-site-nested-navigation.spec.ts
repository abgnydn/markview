// SPDX-License-Identifier: Apache-2.0

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import JSZip from 'jszip';
import { test, expect } from './fixtures';
import { clickOverflowItem } from './helpers';

test('an extracted static site with nested pages loads styles and navigates between folders', async ({ context, page }, testInfo) => {
  test.setTimeout(60_000);

  // GitHub import is an accepted way nested filenames enter a workspace.
  const docs = new Map([
    ['guide.md', '# Guide\n\nGuide root page.'],
    ['docs/nested.md', '# Nested\n\nNested guide page.'],
    ['docs/sub/deep.md', '# Deep\n\nDeep nested page.'],
  ]);
  await context.route(/^https:\/\/api\.github\.com\//, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/repos/abgnydn/nested-docs/git/trees/main') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ tree: [...docs.keys()].map((path) => ({ path, type: 'blob' })) }),
      });
    }
    return route.abort();
  });
  await context.route(/^https:\/\/raw\.githubusercontent\.com\//, (route) => {
    const url = new URL(route.request().url());
    const prefix = '/abgnydn/nested-docs/main/';
    const content = url.pathname.startsWith(prefix)
      ? docs.get(decodeURIComponent(url.pathname.slice(prefix.length)))
      : undefined;
    if (content === undefined) return route.abort();
    return route.fulfill({
      status: 200,
      contentType: 'text/plain; charset=utf-8',
      headers: { 'access-control-allow-origin': '*' },
      body: content,
    });
  });

  await page.goto('/');
  await page.getByPlaceholder(/Paste GitHub URL/i).fill('github.com/abgnydn/nested-docs');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.waitForSelector('.viewer-layout', { timeout: 15_000 });
  await expect(page.locator('.markdown-content').first()).toContainText('Nested guide page.', { timeout: 60_000 });

  await clickOverflowItem(page, 'Export…');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20_000 }),
    page.getByRole('button', { name: /Export as Static Site/ }).click(),
  ]);

  const zip = await JSZip.loadAsync(await readFile(await download.path()));
  const root = 'nested-docs/';
  const relativePages = ['guide.html', 'docs/nested.html', 'docs/sub/deep.html'];
  const relativeEntries = [...relativePages, 'index.html', 'style.css'];
  const entries = new Map(Object.values(zip.files)
    .filter((entry) => !entry.dir)
    .map((entry) => [entry.name, entry] as const));
  expect([...entries.keys()].sort()).toEqual(relativeEntries.map((path) => `${root}${path}`).sort());

  const index = await entries.get(`${root}index.html`)!.async('string');
  const redirect = decodeURI(index.match(/content="0;url=([^"]+)"/)?.[1] ?? '');
  expect(relativePages).toContain(redirect);
  expect(entries.has(`${root}${redirect}`)).toBe(true);

  const directory = testInfo.outputPath('site');
  for (const relative of relativeEntries) {
    const target = join(directory, ...relative.split('/'));
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, await entries.get(`${root}${relative}`)!.async('nodebuffer'));
  }
  const fileUrl = (relative: string) => pathToFileURL(join(directory, ...relative.split('/'))).href;

  const failures: string[] = [];
  const openLocal = async (relative: string) => {
    const local = await context.newPage();
    local.on('requestfailed', (request) => failures.push(request.url().split('/').slice(-2).join('/')));
    await local.goto(fileUrl(relative));
    return local;
  };

  // Opening index.html starts at the first exported page.
  const landing = await openLocal('index.html');
  await expect.soft(landing).toHaveURL(new RegExp(`(?:${relativePages.map((p) => p.replace(/[.]/g, '\\.')).join('|')})$`));

  // A directly opened deep page must get its stylesheet and its sidebar links.
  const direct = await openLocal('docs/sub/deep.html');
  await expect(direct.locator('main')).toContainText('Deep nested page.');
  await expect.soft(direct.locator('body')).toHaveCSS('display', 'flex', { timeout: 3000 });

  const fromDeep = await openLocal('docs/sub/deep.html');
  await fromDeep.getByRole('link', { name: 'docs/nested', exact: true }).click();
  await expect.soft(fromDeep).toHaveURL(fileUrl('docs/nested.html'));
  await expect.soft(fromDeep.locator('main')).toContainText('Nested guide page.', { timeout: 3000 });

  const fromNested = await openLocal('docs/nested.html');
  await fromNested.getByRole('link', { name: 'guide', exact: true }).click();
  await expect.soft(fromNested).toHaveURL(fileUrl('guide.html'));
  await expect.soft(fromNested.locator('main')).toContainText('Guide root page.', { timeout: 3000 });
  await expect.soft(fromNested.locator('body')).toHaveCSS('display', 'flex', { timeout: 3000 });

  const fromRoot = await openLocal('guide.html');
  await fromRoot.getByRole('link', { name: 'docs/sub/deep', exact: true }).click();
  await expect.soft(fromRoot).toHaveURL(fileUrl('docs/sub/deep.html'));
  await expect.soft(fromRoot.locator('main')).toContainText('Deep nested page.', { timeout: 3000 });
  await expect.soft(fromRoot.locator('body')).toHaveCSS('display', 'flex', { timeout: 3000 });

  console.log(`Nested local navigation: failed requests ${JSON.stringify(failures)}`);
});
