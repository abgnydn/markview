// SPDX-License-Identifier: Apache-2.0
/// <reference lib="webworker" />

/**
 * Markdown parse + highlight worker.
 *
 * `renderMarkdown` is synchronous CPU work (micromark tokenizes the whole
 * document, then the remark/rehype plugins walk it), and Shiki's grammar
 * matching is more of the same. On the main thread a 400 KB note blocked
 * for seconds: no scroll, no typing, no animation while it ran. Both stages
 * are pure string → string with no DOM access, so they run unchanged here;
 * only the resulting HTML crosses back.
 *
 * Plugin fences (chart, csv, tabs…) stay raw: their renderers live in the
 * main thread's plugin registry. Mermaid is also left alone (it needs the
 * DOM and is rendered by the page).
 */

import { createCodeBlockWrapper, decodeHtmlEntities, renderMarkdown } from '@markview/core';
import { collectHighlightLangs } from './highlight-langs';

type Highlighter = {
  getLoadedLanguages: () => string[];
  loadLanguage: (lang: unknown) => Promise<void>;
  codeToHtml: (code: string, opts: { lang: string; theme: string }) => string;
};

let highlighter: Highlighter | null = null;
let highlighterPromise: Promise<void> | null = null;
let highlighterFailed = false;
const failedLangs = new Set<string>();

async function ensureHighlighter(): Promise<void> {
  if (highlighter || highlighterFailed) return;
  if (highlighterPromise) {
    await highlighterPromise;
    return;
  }
  highlighterPromise = (async () => {
    try {
      const [{ createHighlighterCore }, { createJavaScriptRegexEngine }, { bundledThemes }] =
        await Promise.all([
          import('shiki/core'),
          import('shiki/engine/javascript'),
          import('shiki/themes'),
        ]);
      const [darkTheme, lightTheme] = await Promise.all([
        bundledThemes['github-dark'](),
        bundledThemes['github-light'](),
      ]);
      highlighter = (await createHighlighterCore({
        themes: [darkTheme.default, lightTheme.default],
        // Zero eager grammars — loaded per document below.
        langs: [],
        engine: createJavaScriptRegexEngine({ forgiving: true }),
      })) as unknown as Highlighter;
    } catch {
      highlighterFailed = true;
    }
  })();
  await highlighterPromise;
}

/** Load exactly the highlightable grammars in `wanted`. */
async function loadLangs(wanted: Set<string>): Promise<void> {
  if (!highlighter || wanted.size === 0) return;
  const loaded = new Set(highlighter.getLoadedLanguages());
  const { bundledLanguages } = await import('shiki/langs');
  await Promise.all(
    [...wanted]
      .filter((lang) => !loaded.has(lang) && !failedLangs.has(lang))
      .map(async (lang) => {
        try {
          const loader = (bundledLanguages as Record<string, () => Promise<{ default: unknown }>>)[lang];
          if (!loader) throw new Error('unknown language');
          await highlighter!.loadLanguage((await loader()).default);
        } catch {
          failedLangs.add(lang);
        }
      }),
  );
}

function highlight(html: string, theme: 'dark' | 'light', pluginLangs: string[]): string {
  if (!highlighter) return html;
  const hl = highlighter;
  const shikiTheme = theme === 'dark' ? 'github-dark' : 'github-light';
  const loaded = new Set(hl.getLoadedLanguages());
  return html.replace(
    /<pre><code class="language-([^"]+)">([\s\S]*?)<\/code><\/pre>/g,
    (match, lang: string, code: string) => {
      if (lang === 'mermaid') return match;
      if (pluginLangs.includes(lang)) return match;
      const decoded = decodeHtmlEntities(code);
      if (!loaded.has(lang)) return createCodeBlockWrapper(lang, match, decoded);
      try {
        return createCodeBlockWrapper(lang, hl.codeToHtml(decoded, { lang, theme: shikiTheme }), decoded);
      } catch {
        return createCodeBlockWrapper(lang, match, decoded);
      }
    },
  );
}

interface RenderRequest {
  id: number;
  content: string;
  /** When set, code fences are highlighted before the HTML is sent back. */
  theme?: 'dark' | 'light';
  /** Fence languages handled by main-thread plugins (left raw). */
  pluginLangs?: string[];
}

self.onmessage = async (e: MessageEvent<RenderRequest>) => {
  const { id, content, theme, pluginLangs } = e.data;
  try {
    let html = await renderMarkdown(content, {
      codeBlockToolbar: false,
      katex: true,
      alerts: true,
    });
    if (theme) {
      // Only pay for Shiki when a fence will actually be highlighted.
      // Plain notes, Mermaid-only notes and plugin-only fences leave
      // `wanted` empty, and the HTML goes back untouched.
      const wanted = collectHighlightLangs(html, pluginLangs);
      if (wanted.size > 0) {
        await ensureHighlighter();
        await loadLangs(wanted);
        html = highlight(html, theme, pluginLangs ?? []);
      }
    }
    (self as unknown as Worker).postMessage({ id, ok: true, html });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: String(err) });
  }
};
