import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './pipeline';

describe('default Markdown sanitization', () => {
  it('preserves ordinary Markdown formatting', async () => {
    const html = await renderMarkdown('# Heading\n\n**Bold** and [link](https://example.com)');
    expect(html).toContain('<h1');
    expect(html).toContain('<strong>Bold</strong>');
    expect(html).toContain('href="https://example.com"');
  });

  it('removes script and iframe elements', async () => {
    const html = await renderMarkdown('<script>example()</script>\n\n<iframe src="https://example.com"></iframe>');
    expect(html).not.toMatch(/<(script|iframe)\b/i);
  });

  it('removes inline event handlers and styles', async () => {
    const html = await renderMarkdown('<img src="https://example.com/image.png" alt="Example" onerror="example()" style="position:fixed">');
    expect(html).toContain('alt="Example"');
    expect(html).not.toMatch(/\s(onerror|style)=/i);
  });

  it('rejects executable URL schemes', async () => {
    const html = await renderMarkdown('<a href="javascript:example()">Example</a>');
    expect(html).not.toMatch(/href=["']javascript:/i);
    expect(html).toContain('Example');
  });

  it('preserves local asset references', async () => {
    const html = await renderMarkdown('![Local](asset:example)');
    expect(html).toContain('src="asset:example"');
  });
});
