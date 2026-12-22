// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { collectHighlightLangs } from '@/lib/markdown/highlight-langs';
import { renderMarkdown } from '@/lib/markdown/pipeline';

describe('collectHighlightLangs', () => {
  it('is empty for a plain note with no code fences', async () => {
    const html = await renderMarkdown('# Title\n\nJust prose and `inline code`.');
    expect(collectHighlightLangs(html).size).toBe(0);
  });

  it('finds the languages of fenced code blocks in rendered markup', async () => {
    const html = await renderMarkdown('```js\nconst a = 1;\n```\n\n```python\nx = 1\n```');
    expect([...collectHighlightLangs(html)].sort()).toEqual(['js', 'python']);
  });

  it('skips mermaid fences (rendered on the main thread)', async () => {
    const html = await renderMarkdown('```mermaid\ngraph TD\nA-->B\n```');
    expect(collectHighlightLangs(html).size).toBe(0);
  });

  it('skips fence languages owned by plugins', async () => {
    const html = '<pre><code class="language-chart">x</code></pre>' +
      '<pre><code class="language-js">y</code></pre>';
    expect([...collectHighlightLangs(html, ['chart'])]).toEqual(['js']);
  });

  it('deduplicates repeated fences and keeps + and # in names', () => {
    const html = '<code class="language-c++"></code><code class="language-c++"></code>' +
      '<code class="language-c#"></code>';
    expect([...collectHighlightLangs(html)].sort()).toEqual(['c#', 'c++']);
  });
});
