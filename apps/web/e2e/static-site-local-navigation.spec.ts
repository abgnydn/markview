// SPDX-License-Identifier: Apache-2.0

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import JSZip from 'jszip';
import { test, expect } from './fixtures';
import { clickOverflowItem, openWithFiles } from './helpers';

test('an extracted static site opens and navigates to files with a literal hash', async ({ context, page }, testInfo) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await openWithFiles(page, [
    { name: 'alpha #1.md', content: '# Alpha\n\nAlpha exported page.' },
    { name: 'beta #2.markdown', content: '# Beta\n\nBeta exported page.' },
  ]);
  await clickOverflowItem(page, 'Export…');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20_000 }),
    page.getByRole('button', { name: /Export as Static Site/ }).click(),
  ]);

  const zip = await JSZip.loadAsync(await readFile(await download.path()));
  const alphaName = 'alpha #1.html';
  const betaName = 'beta #2.html';
  const expected = [alphaName, betaName, 'index.html', 'style.css'];
  const entries = new Map(Object.values(zip.files)
    .filter((entry) => !entry.dir)
    .map((entry) => [entry.name.split('/').at(-1)!, entry]));
  expect([...entries.keys()].sort()).toEqual(expected);

  // Extract only these known fixtures to the per-test output directory.
  const directory = testInfo.outputPath('site');
  await mkdir(directory, { recursive: true });
  for (const name of expected) {
    await writeFile(join(directory, name), await entries.get(name)!.async('nodebuffer'));
  }
  const fileUrl = (name: string) => pathToFileURL(join(directory, name)).href;
  const local = await context.newPage();
  const failed: string[] = [];
  local.on('requestfailed', (request) => failed.push(request.url().split('/').at(-1) ?? ''));
  try {
    await local.goto(fileUrl('index.html'));
    await expect.soft(local).toHaveURL(/(?:alpha%20%231|beta%20%232)\.html$/);
    await expect.soft(local.locator('main')).toContainText(/(?:Alpha|Beta) exported page\./);

    // The first page is readable when addressed correctly; exercise the
    // generated link in Chromium, not just a string comparison in the ZIP.
    await local.goto(fileUrl(alphaName));
    await expect(local.locator('main')).toContainText('Alpha exported page.');
    await local.getByRole('link', { name: /beta #2/i }).click();
    await expect.soft(local).toHaveURL(fileUrl(betaName));
    await expect(local.locator('main')).toContainText('Beta exported page.');
  } finally {
    console.log(`Local navigation: ${new URL(local.url()).pathname.split('/').at(-1)}; failed requests: ${JSON.stringify(failed)}`);
  }
});
