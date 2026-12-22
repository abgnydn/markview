// SPDX-License-Identifier: Apache-2.0
/// <reference lib="webworker" />

/**
 * Markdown parse worker.
 *
 * `renderMarkdown` is synchronous CPU work (micromark tokenizes the whole
 * document, then the remark/rehype plugins walk it). On the main thread a
 * 400 KB note blocks for seconds: no scroll, no typing, no animation while
 * it runs. The pipeline is pure string → string with no DOM access, so it
 * runs unchanged in a worker; only the page's HTML crosses back.
 *
 * Shiki, plugins and Mermaid stay on the main thread (they need the plugin
 * registry / DOM) — see markdown-renderer.tsx.
 */

import { renderMarkdown } from '@markview/core';

interface RenderRequest {
  id: number;
  content: string;
}

self.onmessage = async (e: MessageEvent<RenderRequest>) => {
  const { id, content } = e.data;
  try {
    const html = await renderMarkdown(content, {
      codeBlockToolbar: false,
      katex: true,
      alerts: true,
    });
    (self as unknown as Worker).postMessage({ id, ok: true, html });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: String(err) });
  }
};
