// The pipeline skips rehype-raw when the source contains no raw HTML
// tokens (a full-document reparse saved on every plain markdown file).
// These pin both sides of that switch: plain markdown must render exactly
// as before, and documents WITH raw HTML must still take the parsing +
// sanitizing path.

import { describe, it, expect } from 'vitest';
import { renderMarkdown } from '../pipeline';

describe('raw-HTML fast path', () => {
  it('renders plain markdown without rehype-raw', async () => {
    const html = await renderMarkdown('**bold** and `code`\n\n- one\n- two\n');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<code>code</code>');
    expect(html).toContain('<li>one</li>');
  });

  it('keeps HTML-looking text inside code fences escaped', async () => {
    const html = await renderMarkdown('```html\n<div onclick="x">hi</div>\n```');
    expect(html).toContain('&lt;div');
    expect(html).not.toContain('<div onclick');
  });

  it('still parses and sanitizes raw HTML when present', async () => {
    const kept = await renderMarkdown('hello <em>there</em>');
    expect(kept).toContain('<em>there</em>');
    const stripped = await renderMarkdown('hello <script>alert(1)</script>');
    expect(stripped).not.toContain('<script');
    expect(stripped).not.toContain('alert(1)');
    const comment = await renderMarkdown('a <!-- note --> b');
    expect(comment).toContain('a');
    expect(comment).toContain('b');
  });

  it('handles inline autolinks without treating them as HTML', async () => {
    const html = await renderMarkdown('<https://example.com>');
    expect(html).toContain('href="https://example.com"');
  });
});
