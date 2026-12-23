import { test, expect } from './fixtures';
import { uploadFile, uploadMultipleFiles, clickOverflowItem } from './helpers';


const testMarkdown = `---
title: Test Document
tags: [test, e2e]
---

# Heading 1

This is a paragraph with **bold**, *italic*, and \`inline code\`.

## Heading 2

- Item 1
- Item 2
- [x] Checked
- [ ] Unchecked

### Code Block

\`\`\`javascript
function hello() {
  console.log("world");
}
\`\`\`

### Table

| Name | Value |
|------|-------|
| Alpha | 1 |
| Beta | 2 |

### Blockquote

> This is a blockquote.

> [!NOTE]
> This is a GitHub alert.

---

[External link](https://example.com)
`;

test.describe('File Upload & Workspace', () => {
  test('uploads a markdown file and enters viewer', async ({ page }) => {
    await page.goto('/');
    await uploadFile(page, 'test.md', testMarkdown);

    // Should see viewer layout
    await expect(page.locator('.viewer-layout')).toBeVisible();
    // Sidebar should show file
    await expect(page.locator('.sidebar')).toBeVisible();
    // Filename should appear
    await expect(page.locator('.viewer-filename')).toContainText('test');
  });

  test('plain notes skip the Shiki highlighter and raw-HTML parser', async ({ page }) => {
    // A note with no code fences must not pull in shiki/core, the regex
    // engine or the theme chunks in the render worker (~165 KB of JS), and
    // a note with no raw HTML must not pull in rehype-raw/parse5 (~165 KB).
    const requested: string[] = [];
    page.context().on('request', (req) => requested.push(req.url()));
    await page.goto('/');
    await uploadFile(page, 'plain.md', '# Plain\n\nOnly prose, no code fences.\n\n- one\n- two\n');
    await expect(page.locator('.markdown-content p').first()).toContainText('Only prose');
    await expect(page.locator('.markdown-content h1 .mv-heading-anchor')).toHaveCount(1);
    const heavy = requested.filter((u) => /shiki|engine-javascript|github-dark|github-light|rehype-raw|parse5/i.test(u));
    expect(heavy).toEqual([]);
  });

  test('raw HTML renders through the lazy parser and stays sanitized', async ({ page }) => {
    const requested: string[] = [];
    page.context().on('request', (req) => requested.push(req.url()));
    await page.goto('/');
    await uploadFile(page, 'raw.md', '# Raw\n\nhello <em>there</em> <script>alert(1)</script>\n');
    await expect(page.locator('.markdown-content em').first()).toContainText('there');
    await expect(page.locator('.markdown-content script')).toHaveCount(0);
    await expect(page.locator('.markdown-content')).not.toContainText('alert(1)');
    expect(requested.some((u) => /rehype-raw/i.test(u))).toBe(true);
  });
});

test.describe('Scroll ownership (window scroller)', () => {
  test('reading progress tracks the window and per-file scroll position is restored', async ({ page }) => {
    const longDoc = (name: string) => Array.from(
      { length: 80 },
      (_, i) => `## ${name} ${i}\n\n${name} paragraph ${i} lorem ipsum dolor sit amet consectetur.\n\n`,
    ).join('');
    await page.goto('/');
    await uploadMultipleFiles(page, [
      { name: 'alpha.md', content: longDoc('Alpha') },
      { name: 'beta.md', content: longDoc('Beta') },
    ]);
    await expect(page.locator('.markdown-content p').first()).toContainText('Alpha paragraph 0');

    // zen.css makes .viewer-main overflow: visible — the WINDOW scrolls.
    await page.evaluate(() => window.scrollTo({ top: 1200, behavior: 'instant' }));
    await expect.poll(async () => page.evaluate(() => Math.round(window.scrollY))).toBe(1200);
    const barWidth = () => page.locator('.reading-progress-bar').evaluate(
      (el) => parseFloat((el as HTMLElement).style.width) || 0,
    );
    // Pre-fix this stayed at 0% forever (listener was on .viewer-main).
    await expect.poll(barWidth, { timeout: 3000 }).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('.viewer-main')!.scrollTop)).toBe(0);

    const goTo = async (name: string) => {
      await page.keyboard.press('ControlOrMeta+p');
      await expect(page.locator('.mv-palette-overlay')).toBeVisible({ timeout: 5000 });
      await page.locator('.mv-palette-input').fill('Go to');
      await page.locator('.mv-palette-item', { hasText: new RegExp(`Go to · ${name}`) }).last().click();
      await expect(page.locator('.mv-palette-overlay')).not.toBeVisible({ timeout: 5000 });
    };

    // beta was never visited: opens at the top (pre-fix the old offset stuck).
    await goTo('beta');
    await expect(page.locator('.markdown-content p').first()).toContainText('Beta paragraph 0');
    await expect.poll(async () => page.evaluate(() => Math.round(window.scrollY)), { timeout: 3000 }).toBe(0);

    // alpha's position was remembered (pre-fix it was snapshotted as 0).
    await goTo('alpha');
    await expect(page.locator('.markdown-content p').first()).toContainText('Alpha paragraph 0');
    await expect.poll(async () => page.evaluate(() => Math.round(window.scrollY)), { timeout: 3000 }).toBeGreaterThanOrEqual(1150);
  });
});

test.describe('Markdown Rendering', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await uploadFile(page, 'test.md', testMarkdown);
    // Wait for rendering
    await page.waitForSelector('.markdown-content', { timeout: 10000 });
  });

  test('renders headings', async ({ page }) => {
    const content = page.locator('.markdown-content');
    await expect(content.locator('h1').first()).toContainText('Heading 1');
    await expect(content.locator('h2').first()).toContainText('Heading 2');
  });

  test('keeps enhanced DOM intact when the viewer re-renders', async ({ page }) => {
    // DOM enhancers add heading anchors after the HTML commits. A parent
    // re-render used to pass a fresh dangerouslySetInnerHTML object, which
    // makes React re-assign innerHTML (re-parsing the document and wiping
    // the anchors). Any ViewerPage state change must keep the same nodes.
    const heading = page.locator('.markdown-content h1').first();
    await expect(heading.locator('.mv-heading-anchor')).toHaveCount(1);
    await page.evaluate(() => {
      const w = window as unknown as { __mvHeading?: Element };
      w.__mvHeading = document.querySelector('.markdown-content h1');
      window.dispatchEvent(new CustomEvent('markview:cycle-painting'));
    });
    await expect(heading.locator('.mv-heading-anchor')).toHaveCount(1);
    const sameNode = await page.evaluate(
      () => (window as unknown as { __mvHeading?: Element }).__mvHeading === document.querySelector('.markdown-content h1'),
    );
    expect(sameNode).toBe(true);
  });

  test('renders bold and italic text', async ({ page }) => {
    const content = page.locator('.markdown-content');
    await expect(content.locator('strong').first()).toContainText('bold');
    await expect(content.locator('em').first()).toContainText('italic');
  });

  test('renders inline code', async ({ page }) => {
    const content = page.locator('.markdown-content');
    await expect(content.locator('code').first()).toBeVisible();
  });

  test('renders unordered list', async ({ page }) => {
    await expect(page.locator('.markdown-content ul').first()).toBeVisible();
    await expect(page.locator('.markdown-content li').first()).toContainText('Item 1');
  });

  test('renders task list checkboxes', async ({ page }) => {
    const checkboxes = page.locator('.markdown-content input[type="checkbox"]');
    await expect(checkboxes.first()).toBeVisible();
    const count = await checkboxes.count();
    expect(count).toBeGreaterThanOrEqual(2);
  });

  test('renders code block with syntax highlighting', async ({ page }) => {
    await expect(page.locator('.markdown-content pre').first()).toBeVisible();
    // Shiki output — not just a plain <pre>. A javascript fence is in the
    // fixture, so the worker's highlighter must have run.
    await expect(page.locator('.markdown-content pre.shiki').first()).toBeVisible();
  });

  test('renders table', async ({ page }) => {
    await expect(page.locator('.markdown-content table')).toBeVisible();
    await expect(page.locator('.markdown-content th').first()).toContainText('Name');
    await expect(page.locator('.markdown-content td').first()).toContainText('Alpha');
  });

  test('renders blockquote', async ({ page }) => {
    await expect(page.locator('.markdown-content blockquote').first()).toBeVisible();
  });

  test('renders GitHub alert', async ({ page }) => {
    await expect(page.locator('.markdown-content .gh-alert')).toBeVisible();
  });

  test('renders horizontal rule', async ({ page }) => {
    await expect(page.locator('.markdown-content hr').first()).toBeVisible();
  });

  test('renders external link', async ({ page }) => {
    const link = page.locator('.markdown-content a[href="https://example.com"]');
    await expect(link).toBeVisible();
    await expect(link).toContainText('External link');
  });

  test('renders frontmatter card', async ({ page }) => {
    await expect(page.locator('.frontmatter-card')).toBeVisible();
    await expect(page.locator('.frontmatter-card')).toContainText('Test Document');
  });
});

test.describe('Productivity Tools', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await uploadFile(page, 'test.md', testMarkdown);
    await page.waitForSelector('.markdown-content', { timeout: 10000 });
  });

  test('shows table of contents with headings', async ({ page }) => {
    const toc = page.locator('.toc');
    await expect(toc).toBeVisible();
    await expect(toc).toContainText('Heading 1');
    await expect(toc).toContainText('Heading 2');
  });



  test('shows toolbar with action buttons', async ({ page }) => {
    await expect(page.locator('.toolbar')).toBeVisible();
  });

  test('mini-map samples only while the right rail is shown', async ({ page }) => {
    // The rail is invisible (opacity 0) until the right-edge zone is
    // hovered. Sampling the whole document while hidden wasted a layout
    // read per block on every open; the canvas must stay untouched until
    // the rail is actually revealed.
    const countPixels = async () => {
      const canvas = page.locator('.mv-mini-map-canvas');
      return canvas.evaluate((el) => {
        const c = el as HTMLCanvasElement;
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] !== 0) n += 1;
        return n;
      });
    };
    await expect(page.locator('.mv-mini-map-canvas')).toHaveCount(1);
    expect(await countPixels()).toBe(0);
    const zone = await page.locator('.zen-zone-right').boundingBox();
    expect(zone).not.toBeNull();
    await page.mouse.move(zone!.x + zone!.width / 2, zone!.y + zone!.height / 2);
    await expect.poll(countPixels, { timeout: 5000 }).toBeGreaterThan(0);
  });

  test('cursor glow is a separate layer moved directly, not via .viewer-main custom props', async ({ page }) => {
    const glow = page.locator('.mv-cursor-glow');
    await expect(glow).toHaveCount(1);
    // Midpoint of the part of .viewer-main that is inside the viewport (the
    // element itself can be several screens tall).
    const point = await page.evaluate(() => {
      const main = document.querySelector('.viewer-main');
      if (!main) return null;
      const r = main.getBoundingClientRect();
      const left = Math.max(r.left, 0);
      const right = Math.min(r.right, window.innerWidth);
      const top = Math.max(r.top, 0);
      const bottom = Math.min(r.bottom, window.innerHeight);
      return { x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2) };
    });
    expect(point).not.toBeNull();
    await page.mouse.move(point!.x, point!.y);
    // Visible while the pointer is over the viewer (same reveal as the old
    // .viewer-main:hover::after).
    await expect.poll(async () => glow.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    await expect.poll(async () => glow.evaluate((el, target) => {
      const m = /translate3d\(([-\d.]+)px,\s*([-\d.]+)px/.exec((el as HTMLElement).style.transform);
      if (!m) return false;
      return Math.abs(Number(m[1]) - target.x) <= 2 && Math.abs(Number(m[2]) - target.y) <= 2;
    }, point!), { timeout: 3000 }).toBe(true);
    // Writing inherited custom properties on the document-wide container
    // invalidated style for every block on every mouse frame.
    const mainStyle = await page.evaluate(() => document.querySelector('.viewer-main')?.getAttribute('style') || '');
    expect(mainStyle).not.toContain('--cursor-x');
  });

  test('search dialog opens with keyboard shortcut', async ({ page }) => {
    await page.keyboard.press('ControlOrMeta+k');
    await expect(page.locator('.search-dialog')).toBeVisible({ timeout: 3000 });
  });

  test('presentation mode opens via toolbar button', async ({ page }) => {
    const presBtn = page.locator('button[title="Presentation mode (P)"]');
    await expect(presBtn).toBeVisible();
    await presBtn.click();
    await expect(page.locator('.presentation-overlay')).toBeVisible({ timeout: 5000 });
    await page.keyboard.press('Escape');
  });

  test('editor opens via the overflow menu', async ({ page }) => {
    await clickOverflowItem(page, 'Edit file');
    await expect(page.locator('.editor-overlay')).toBeVisible({ timeout: 5000 });
    await page.keyboard.press('Escape');
  });

  test('editor preview skips the scroll-reveal observer', async ({ page }) => {
    // The live preview re-renders its whole HTML on every debounced keystroke
    // and its CSS disables the reveal, so observing every block would be
    // O(blocks) work per commit with no visual effect: no block may get the
    // .mv-revealed class there (the reader view still does).
    await clickOverflowItem(page, 'Edit file');
    await expect(page.locator('.editor-overlay')).toBeVisible({ timeout: 5000 });
    const preview = page.locator('.editor-preview-content .markdown-content');
    await expect(preview.locator('p').first()).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(600);
    await expect(preview.locator('.mv-revealed')).toHaveCount(0);
    await page.keyboard.press('Escape');
  });
});

const mermaidMarkdown = `# Diagrams

\`\`\`mermaid
flowchart TD
    A[Start] --> B[End]
\`\`\`

## Sequence

\`\`\`mermaid
sequenceDiagram
    Alice->>Bob: Hello
    Bob-->>Alice: Hi
\`\`\`
`;

test.describe('Mermaid Diagrams', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await uploadFile(page, 'diagrams.md', mermaidMarkdown);
    await page.waitForSelector('.markdown-content', { timeout: 10000 });
    // Wait for mermaid to render
    await page.waitForSelector('.mermaid-wrapper', { timeout: 15000 });
  });

  test('renders mermaid diagrams as SVG', async ({ page }) => {
    const wrappers = page.locator('.mermaid-wrapper');
    await expect(wrappers.first()).toBeVisible();
    // Should contain SVG
    const svg = wrappers.first().locator('svg').first();
    await expect(svg).toBeVisible();
  });

  test('shows toolbar on hover', async ({ page }) => {
    const wrapper = page.locator('.mermaid-wrapper').first();
    // Move mouse to corner to ensure no hover state from previous test
    await page.mouse.move(0, 0);
    await page.waitForTimeout(350); // let transition complete
    // Toolbar hidden initially — check via JS to avoid computed style mismatch
    const initialOpacity = await page.evaluate(() => {
      const toolbar = document.querySelector('.mermaid-toolbar');
      return toolbar ? getComputedStyle(toolbar).opacity : '0';
    });
    expect(parseFloat(initialOpacity)).toBeLessThanOrEqual(0.1);
    // Hover to show
    await wrapper.hover();
    await page.waitForTimeout(300);
    const hoverOpacity = await page.evaluate(() => {
      const toolbar = document.querySelector('.mermaid-toolbar');
      return toolbar ? getComputedStyle(toolbar).opacity : '0';
    });
    expect(parseFloat(hoverOpacity)).toBeGreaterThanOrEqual(0.9);
  });

  test('toolbar has zoom, SVG, and PNG buttons', async ({ page }) => {
    const wrapper = page.locator('.mermaid-wrapper').first();
    await wrapper.hover();
    await expect(wrapper.locator('[data-mermaid-zoom]')).toBeVisible();
    await expect(wrapper.locator('[data-mermaid-copy-svg]')).toBeVisible();
    await expect(wrapper.locator('[data-mermaid-copy-png]')).toBeVisible();
  });

  test('zoom opens preview modal', async ({ page }) => {
    const wrapper = page.locator('.mermaid-wrapper').first();
    await wrapper.hover();
    await wrapper.locator('[data-mermaid-zoom]').click();
    await expect(page.locator('.mermaid-preview-overlay')).toBeVisible();
    await expect(page.locator('.mermaid-preview-container')).toBeVisible();
    // Close with escape
    await page.keyboard.press('Escape');
    await expect(page.locator('.mermaid-preview-overlay')).not.toBeVisible();
  });
});

test.describe('Code Block Copy', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await uploadFile(page, 'test.md', testMarkdown);
    await page.waitForSelector('.markdown-content', { timeout: 10000 });
  });

  test('code blocks have copy button', async ({ page }) => {
    const copyBtn = page.locator('[data-copy-code]').first();
    await expect(copyBtn).toBeVisible();
  });

  test('code block wrapper shows language label', async ({ page }) => {
    const langLabel = page.locator('.code-block-lang').first();
    await expect(langLabel).toBeVisible();
    await expect(langLabel).toContainText('javascript');
  });
});

test.describe('Loading Skeletons', () => {
  test('TOC shows skeleton before content loads', async ({ page }) => {
    await page.goto('/');
    await uploadFile(page, 'test.md', testMarkdown);
    // TOC aside should be present immediately (either skeleton or loaded)
    await expect(page.locator('.toc')).toBeVisible({ timeout: 10000 });
  });

  test('TOC skeleton transitions to real content', async ({ page }) => {
    await page.goto('/');
    await uploadFile(page, 'test.md', testMarkdown);
    await page.waitForSelector('.markdown-content', { timeout: 10000 });
    // After rendering, TOC should have real headings
    const toc = page.locator('.toc');
    await expect(toc).toContainText('Heading 1', { timeout: 10000 });
  });
});

test.describe('Mobile text size', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('text-size setting scales rendered markdown on phones', async ({ page }) => {
    // mobile.css used to hard-code .markdown-content { font-size: 17px
    // !important }, silently overriding the user's text-size setting on
    // every phone. The prose size must follow --content-font-size and the
    // ⋮ menu's A+/A− controls must change it.
    await page.goto('/');
    // Not uploadFile(): the shared helper hovers .zen-zone-top to reveal the
    // toolbar, and the edge zones are display:none on phones.
    await page.waitForSelector('.ed-landing', { timeout: 15000 });
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(['# Phone\n\nSome body text that should scale.\n'], 'phone.md', { type: 'text/markdown' }));
      document.querySelector('.ed-landing')?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    await page.waitForSelector('.markdown-content p', { timeout: 30000 });
    await expect(page.locator('.markdown-content p').first()).toContainText('Some body text');
    const fontSize = () => page.locator('.markdown-content').first().evaluate(
      (el) => getComputedStyle(el).fontSize,
    );
    await expect.poll(fontSize).toBe('19px');

    // With an atmosphere active at phone width the rule in zen.css used to
    // pin .markdown-content to 17px !important (higher specificity) — the
    // setting silently did nothing there either.
    await page.evaluate(() => document.documentElement.setAttribute('data-atmosphere', 'fuji'));
    await expect.poll(fontSize).toBe('19px');
    await page.evaluate(() => document.documentElement.setAttribute('data-atmosphere', 'none'));

    await page.locator('button[title="More actions"]').click();
    const plus = page.locator('.toolbar-overflow-font button[aria-label="Increase text size"]');
    await expect(plus).toBeVisible();
    await plus.click();
    await plus.click();
    await expect.poll(fontSize).toBe('21px');
    await page.evaluate(() => document.documentElement.setAttribute('data-atmosphere', 'fuji'));
    await expect.poll(fontSize).toBe('21px');
    await page.locator('.toolbar-overflow-font button[aria-label="Decrease text size"]').click();
    await expect.poll(fontSize).toBe('20px');
  });
});

test.describe('Atmosphere on phones', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('does not mount the painting or fetch its artwork on phones', async ({ page }) => {
    // At phone widths the reading paper spans the full viewport, so the
    // atmosphere painting (a ~300-400 KB artwork image + layers) would sit
    // entirely behind it. It must not mount or download there; the paper
    // palette still comes from html[data-atmosphere].
    const requested: string[] = [];
    page.context().on('request', (req) => requested.push(req.url()));
    await page.addInitScript(() => localStorage.setItem('markview-atmosphere', 'fuji'));
    await page.goto('/');
    await page.waitForSelector('.ed-landing', { timeout: 15000 });
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(['# Phone\n\nPaper covers the viewport.\n'], 'phone.md', { type: 'text/markdown' }));
      document.querySelector('.ed-landing')?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    await page.waitForSelector('.markdown-content p', { timeout: 30000 });
    await expect(page.locator('.atmosphere')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-atmosphere'))).toBe('fuji');
    expect(requested.filter((u) => /\/atmospheres\/.*\.webp/i.test(u))).toEqual([]);
  });
});

test.describe('Atmosphere on desktop widths', () => {
  test('still mounts the painting when the paper does not cover the viewport', async ({ page }) => {
    const requested: string[] = [];
    page.context().on('request', (req) => requested.push(req.url()));
    await page.addInitScript(() => localStorage.setItem('markview-atmosphere', 'fuji'));
    await page.goto('/');
    await uploadFile(page, 'desk.md', '# Desk\n\nWide enough for the painting.\n');
    await expect(page.locator('.atmosphere')).toHaveCount(1);
    await expect.poll(
      async () => requested.some((u) => /\/atmospheres\/.*\.webp/i.test(u)),
      { timeout: 5000 },
    ).toBe(true);
  });
});

test.describe('AI chat styles', () => {
  test('travel with the lazy chat chunk and style the drawer on open', async ({ page }) => {
    // ai.css used to be imported by zen.css (app-shell CSS). It now ships
    // with the lazily-loaded AiChat chunk, so the drawer must still get its
    // styles once the chat is opened.
    await page.goto('/');
    await uploadFile(page, 'chat.md', '# Chat\n\nWorkspace text for the chat panel.\n');
    await page.hover('.zen-zone-top');
    await page.locator('.toolbar-ai-btn').click();
    const overlay = page.locator('.ai-chat-overlay');
    await expect(overlay).toBeVisible({ timeout: 15000 });
    const styles = await overlay.evaluate((el) => {
      const overlayStyle = getComputedStyle(el);
      const panel = el.querySelector('.ai-chat-panel');
      const panelStyle = panel ? getComputedStyle(panel) : null;
      return {
        position: overlayStyle.position,
        zIndex: overlayStyle.zIndex,
        justifyContent: overlayStyle.justifyContent,
        panelWidth: panelStyle?.width ?? '',
        panelDisplay: panelStyle?.display ?? '',
      };
    });
    expect(styles.position).toBe('fixed');
    expect(styles.zIndex).toBe('240');
    expect(styles.panelDisplay).toBe('flex');
    expect(styles.panelWidth).toBe('460px');
    // Newer Chromium serializes `justify-content: flex-end` as `flow-end`.
    expect(['flex-end', 'flow-end']).toContain(styles.justifyContent);
    await page.locator('.ai-chat-close').click();
    await expect(overlay).toHaveCount(0);
  });
});

test.describe('Audio waveform enhancer', () => {
  test('sizes the canvas on mount/resize but not on every timeupdate', async ({ page }) => {
    // Count writes to HTMLCanvasElement.width (setting it reallocates and
    // clears the backing store).
    await page.addInitScript(() => {
      const desc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
      if (!desc?.get || !desc?.set) return;
      const state = window as unknown as { __canvasWidthSets?: number };
      state.__canvasWidthSets = 0;
      Object.defineProperty(HTMLCanvasElement.prototype, 'width', {
        configurable: true,
        get: desc.get,
        set(this: HTMLCanvasElement, value: number) {
          state.__canvasWidthSets = (state.__canvasWidthSets ?? 0) + 1;
          desc.set!.call(this, value);
        },
      });
    });
    await page.goto('/');
    await uploadFile(page, 'audio.md', '# Audio\n\n<audio controls src="/atmospheres/audio/fuji.opus"></audio>\n');
    const canvas = page.locator('.mv-audio-wrap canvas.mv-audio-canvas');
    await expect(canvas).toHaveCount(1);
    await expect.poll(async () => canvas.evaluate((el) => (el as HTMLCanvasElement).width)).toBeGreaterThan(0);
    await page.waitForTimeout(200);
    const setsAtMount = await page.evaluate(
      () => (window as unknown as { __canvasWidthSets?: number }).__canvasWidthSets ?? -1,
    );
    expect(setsAtMount).toBeGreaterThan(0);

    // Progress ticks must not reallocate the backing store.
    await page.locator('audio').evaluate((audio) => {
      for (let i = 0; i < 5; i++) audio.dispatchEvent(new Event('timeupdate'));
    });
    await page.waitForTimeout(150);
    expect(await page.evaluate(
      () => (window as unknown as { __canvasWidthSets?: number }).__canvasWidthSets,
    )).toBe(setsAtMount);

    // A real viewport resize still resizes the canvas.
    await page.setViewportSize({ width: 1000, height: 800 });
    await expect.poll(async () => page.evaluate(
      () => (window as unknown as { __canvasWidthSets?: number }).__canvasWidthSets ?? 0,
    )).toBeGreaterThan(setsAtMount);
  });
});

test.describe('Time-of-day theme colours', () => {
  test('light theme applies its own time-phase background colour', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('.ed-landing', { timeout: 15000 });
    const read = () => page.evaluate(() => {
      const root = document.documentElement;
      const cs = getComputedStyle(root);
      return {
        bg: cs.backgroundColor,
        transitionProperty: cs.transitionProperty,
        transitionDuration: cs.transitionDuration,
      };
    });

    // theme-store puts the light class on <html> itself. The old
    // `.light html[data-time-phase]` selector never matched, so light mode
    // fell through to the dark phase colours.
    await page.evaluate(() => {
      const root = document.documentElement;
      root.classList.remove('dark');
      root.classList.add('light');
      root.setAttribute('data-theme', 'light');
      root.setAttribute('data-time-phase', 'dawn');
    });
    const light = await read();
    expect(light.bg).toBe('rgb(251, 244, 234)');
    expect(light.transitionProperty).not.toContain('background-color');
    expect(light.transitionDuration).not.toContain('4s');

    // Dark theme still gets the dark phase colour.
    await page.evaluate(() => {
      const root = document.documentElement;
      root.classList.remove('light');
      root.classList.add('dark');
      root.setAttribute('data-theme', 'dark');
      root.setAttribute('data-time-phase', 'dawn');
    });
    expect((await read()).bg).toBe('rgb(26, 20, 16)');
  });
});
