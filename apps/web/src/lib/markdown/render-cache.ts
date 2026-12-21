// SPDX-License-Identifier: Apache-2.0

/**
 * Small LRU of finished markdown HTML.
 *
 * Switching files re-parses and re-highlights content that was already
 * rendered moments ago (A → B → A is the common flow). The cache is keyed by
 * the exact source + theme, not a hash: a collision would show the wrong
 * document. Bounded by entry count and total characters so a long session
 * over large documents keeps memory flat.
 */

interface CachedRender {
  html: string;
  bytes: number;
}

export const RENDER_CACHE_MAX_ENTRIES = 4;
export const RENDER_CACHE_MAX_BYTES = 16 * 1024 * 1024;

const cache = new Map<string, CachedRender>();
let cacheBytes = 0;

export function cacheKeyFor(content: string, theme: 'dark' | 'light', interactiveTasks: boolean): string {
  return `${theme}:${interactiveTasks ? 1 : 0}:${content}`;
}

export function readRenderCache(key: string): string | null {
  const hit = cache.get(key);
  if (!hit) return null;
  // Refresh the LRU position.
  cache.delete(key);
  cache.set(key, hit);
  return hit.html;
}

export function writeRenderCache(key: string, html: string): void {
  const bytes = key.length + html.length;
  if (bytes > RENDER_CACHE_MAX_BYTES) return;
  const existing = cache.get(key);
  if (existing) {
    cacheBytes -= existing.bytes;
    cache.delete(key);
  }
  cache.set(key, { html, bytes });
  cacheBytes += bytes;
  for (const [oldKey, entry] of cache) {
    if (cache.size <= RENDER_CACHE_MAX_ENTRIES && cacheBytes <= RENDER_CACHE_MAX_BYTES) break;
    cache.delete(oldKey);
    cacheBytes -= entry.bytes;
  }
}

/** Visible for tests only. */
export function resetRenderCache(): void {
  cache.clear();
  cacheBytes = 0;
}

/** Visible for tests only. */
export function renderCacheStats(): { entries: number; bytes: number } {
  return { entries: cache.size, bytes: cacheBytes };
}
