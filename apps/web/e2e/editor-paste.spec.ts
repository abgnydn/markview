import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { uploadFile } from './helpers';

const TSV = 'name\tcount\nAda\t2';

async function pasteText(page: Page, text: string) {
  await page.evaluate(async (value) => {
    await navigator.clipboard.writeText(value);
  }, text);
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  await page.keyboard.press(`${mod}+v`);
}

async function openEditor(page: import('@playwright/test').Page) {
  await page.hover('.zen-zone-top');
  await page.keyboard.press('e');
  await expect(page.locator('.editor-overlay')).toBeVisible();
  await expect(page.locator('.cm-content')).toBeVisible();
}

test.describe('Editor smart paste', () => {
  test('keeps literal paste inside fenced code, converts in prose, undo+save/reopen', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/');
    await uploadFile(
      page,
      'paste.md',
      [
        '# Paste test',
        '',
        '```js',
        'const seed = 1;',
        '```',
        '',
        'PROSE',
      ].join('\n'),
    );

    await openEditor(page);
    const editor = page.locator('.cm-content');
    const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

    // Inside fenced code (nested JS language): TSV paste must stay literal.
    await editor.getByText('const seed = 1;').click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await pasteText(page, TSV);

    await expect(editor).toContainText('name\tcount');
    await expect(editor).toContainText('Ada\t2');
    await expect(editor).not.toContainText('| name | count |');

    // Undo removes the pasted TSV but keeps code intact.
    await page.keyboard.press(`${mod}+z`);
    await expect(editor).toContainText('const seed = 1;');
    await expect(editor).not.toContainText('name\tcount');
    await expect(editor).not.toContainText('| name | count |');

    // Re-paste after undo: still literal inside code.
    await pasteText(page, TSV);
    await expect(editor).toContainText('name\tcount');
    await expect(editor).toContainText('Ada\t2');
    await expect(editor).not.toContainText('| name | count |');

    // Save and reopen: literal TSV remains in code (no table corruption).
    await page.keyboard.press(`${mod}+s`);
    await page.keyboard.press('Escape');
    await expect(page.locator('.editor-overlay')).toHaveCount(0);

    await openEditor(page);
    const reopened = page.locator('.cm-content');
    await expect(reopened).toContainText('const seed = 1;');
    await expect(reopened).toContainText('name\tcount');
    await expect(reopened).toContainText('Ada\t2');
    await expect(reopened).not.toContainText('| name | count |');

    // Outside code (prose): same TSV becomes a markdown table (control).
    await reopened.getByText('PROSE').click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await pasteText(page, TSV);
    await expect(reopened).toContainText('| name | count |');
    await expect(reopened).toContainText('| Ada | 2 |');
  });
});
