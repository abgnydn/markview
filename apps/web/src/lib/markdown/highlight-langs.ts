// SPDX-License-Identifier: Apache-2.0

/**
 * Languages a rendered document actually asks Shiki to highlight.
 *
 * The render worker only needs Shiki when at least one fence will be
 * highlighted. Plain notes (no fences), Mermaid-only notes, and notes
 * that only use plugin fences don't need it at all: loading
 * shiki/core + the JS regex engine + theme chunks for them cost
 * ~150 KB of worker JavaScript and noticeably delayed the first paint.
 */
const CODE_LANG_RE = /<code class="language-([\w+#-]+)">/g;

/** Fence languages in `html` that Shiki (not a plugin) should handle. */
export function collectHighlightLangs(
  html: string,
  pluginLangs: readonly string[] = [],
): Set<string> {
  const wanted = new Set<string>();
  for (const match of html.matchAll(CODE_LANG_RE)) {
    const lang = match[1];
    if (lang === 'mermaid') continue;
    if (pluginLangs.includes(lang)) continue;
    wanted.add(lang);
  }
  return wanted;
}
