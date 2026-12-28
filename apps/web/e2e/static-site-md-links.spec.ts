// SPDX-License-Identifier: Apache-2.0

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import JSZip from 'jszip';
import { test, expect } from './fixtures';
import { clickOverflowItem } from './helpers';

// Internal markdown links work in the app (markdown-renderer navigates by
// basename), so an exported site must land on the corresponding HTML page.
// The controls — external href, same-page fragment, stylesheet — must stay
// byte-identical and keep working on unchanged code.
const guide = [
  '# Guide',
  '',
  'Guide root page.',
  '',
  '## Guide section',
  '',
  'Guide anchor target.',
  '',
  '[Notes](notes.md) · [Notes anchor](notes.md#notes-section) · [External](https://example.com/) · [Local anchor](#guide-section)',
  '',
  '[[notes|notes wikilink]]',
].join('\n');
const notes = [
  '# Notes',
  '',
  'Notes root page.',
  '',
  '## Notes section',
  '',
  'Notes anchor target.',
].join('\n');
const nested = [
  '# Nested',
  '',
  'Nested source page.',
  '',
  '[Guide](guide.md) · [Guide section](guide.md#guide-section)',
].join('\n');

test('an extracted static site follows internal markdown links between pages', async ({ context, page }, testInfo) => {
  test.setTimeout(60_000);

  // GitHub import is the accepted input path for nested filenames.
  const docs = new Map([
    ['guide.md', guide],
    ['notes.md', notes],
    ['docs/nested.md', nested],
  ]);
  await context.route(/^https:\/\/api\.github\.com\//, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/repos/abgnydn/md-links/git/trees/main') {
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
    const prefix = '/abgnydn/md-links/main/';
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
  await page.getByPlaceholder(/Paste GitHub URL/i).fill('github.com/abgnydn/md-links');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.waitForSelector('.viewer-layout', { timeout: 15_000 });
  await expect(page.locator('.markdown-content').first()).toContainText('Nested source page.', { timeout: 60_000 });

  await clickOverflowItem(page, 'Export…');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20_000 }),
    page.getByRole('button', { name: /Export as Static Site/ }).click(),
  ]);

  const zip = await JSZip.loadAsync(await readFile(await download.path()));
  const root = 'md-links/';
  const relativePages = ['docs/nested.html', 'guide.html', 'notes.html'];
  const relativeEntries = [...relativePages, 'index.html', 'style.css'];
  const entries = new Map(Object.values(zip.files)
    .filter((entry) => !entry.dir)
    .map((entry) => [entry.name, entry] as const));
  expect([...entries.keys()].sort()).toEqual(relativeEntries.map((path) => `${root}${path}`).sort());

  const directory = testInfo.outputPath('site');
  for (const relative of relativeEntries) {
    const target = join(directory, ...relative.split('/'));
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, await entries.get(`${root}${relative}`)!.async('nodebuffer'));
  }
  const fileUrl = (relative: string) => pathToFileURL(join(directory, ...relative.split('/'))).href;

  // Controls — must hold on unchanged code: external and same-page links
  // are byte-identical in the extracted HTML, and the stylesheet loads.
  const guideHtml = await readFile(join(directory, 'guide.html'), 'utf8');
  expect(guideHtml).toContain('href="https://example.com/"');
  expect(guideHtml).toContain('href="#guide-section"');

  const failures: string[] = [];
  const openLocal = async (relative: string) => {
    const local = await context.newPage();
    local.on('requestfailed', (request) => failures.push(request.url().split('/').slice(-2).join('/')));
    await local.goto(fileUrl(relative));
    return local;
  };

  const control = await openLocal('guide.html');
  await expect(control.locator('body')).toHaveCSS('display', 'flex');
  await control.getByRole('link', { name: 'Local anchor', exact: true }).click();
  await expect(control).toHaveURL(`${fileUrl('guide.html')}#guide-section`);
  await expect(control.locator('main')).toContainText('Guide anchor target.');
  await control.close();

  // Internal .md links must land on the exported HTML pages, with fragments
  // preserved. One fresh page per scenario so every failure is independent.
  const scenarios = [
    { from: 'guide.html', link: 'Notes', to: 'notes.html', marker: 'Notes root page.' },
    { from: 'guide.html', link: 'notes wikilink', to: 'notes.html', marker: 'Notes root page.' }, // [[notes|...]] wikilink
    { from: 'guide.html', link: 'Notes anchor', to: 'notes.html#notes-section', marker: 'Notes anchor target.' },
    { from: 'docs/nested.html', link: 'Guide', to: 'guide.html', marker: 'Guide root page.' },
    { from: 'docs/nested.html', link: 'Guide section', to: 'guide.html#guide-section', marker: 'Guide anchor target.' },
  ] as const;
  for (const scenario of scenarios) {
    const local = await openLocal(scenario.from);
    await local.getByRole('link', { name: scenario.link, exact: true }).click();
    const [path, hash] = scenario.to.split('#');
    await expect.soft(local).toHaveURL(hash ? `${fileUrl(path)}#${hash}` : fileUrl(path));
    await expect.soft(local.locator('main')).toContainText(scenario.marker, { timeout: 3000 });
    await local.close();
  }

  console.log(`Internal md navigation: failed requests ${JSON.stringify(failures)}`);
});
