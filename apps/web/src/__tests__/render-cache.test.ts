// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it } from 'vitest';
import {
  RENDER_CACHE_MAX_BYTES,
  RENDER_CACHE_MAX_ENTRIES,
  cacheKeyFor,
  readRenderCache,
  renderCacheStats,
  resetRenderCache,
  writeRenderCache,
} from '@/lib/markdown/render-cache';

beforeEach(() => {
  resetRenderCache();
});

describe('render cache', () => {
  it('keys by theme and interactive tasks so neither mixes', () => {
    expect(cacheKeyFor('doc', 'dark', false)).not.toBe(cacheKeyFor('doc', 'light', false));
    expect(cacheKeyFor('doc', 'dark', false)).not.toBe(cacheKeyFor('doc', 'dark', true));
    expect(cacheKeyFor('doc', 'dark', false)).toBe(cacheKeyFor('doc', 'dark', false));
  });

  it('misses unknown keys and hits written ones', () => {
    const key = cacheKeyFor('hello', 'dark', false);
    expect(readRenderCache(key)).toBeNull();
    writeRenderCache(key, '<p>hello</p>');
    expect(readRenderCache(key)).toBe('<p>hello</p>');
  });

  it('evicts the least recently used entry', () => {
    const keys = Array.from({ length: RENDER_CACHE_MAX_ENTRIES + 1 }, (_, i) => cacheKeyFor(`doc-${i}`, 'dark', false));
    for (const [i, key] of keys.entries()) writeRenderCache(key, `<p>${i}</p>`);
    // Touch the oldest surviving entry, then overflow again.
    expect(readRenderCache(keys[1])).toBe('<p>1</p>');
    writeRenderCache(cacheKeyFor('overflow', 'dark', false), '<p>x</p>');
    expect(readRenderCache(keys[1])).toBe('<p>1</p>');
    expect(readRenderCache(keys[0])).toBeNull();
    expect(renderCacheStats().entries).toBe(RENDER_CACHE_MAX_ENTRIES);
  });

  it('stays under the byte budget', () => {
    const chunk = 'x'.repeat(Math.floor(RENDER_CACHE_MAX_BYTES / 3));
    for (let i = 0; i < 4; i++) writeRenderCache(cacheKeyFor(`big-${i}`, 'dark', false), chunk);
    const stats = renderCacheStats();
    expect(stats.bytes).toBeLessThanOrEqual(RENDER_CACHE_MAX_BYTES);
    expect(stats.entries).toBeLessThanOrEqual(RENDER_CACHE_MAX_ENTRIES);
  });

  it('refuses a single entry larger than the budget', () => {
    writeRenderCache('huge', 'x'.repeat(RENDER_CACHE_MAX_BYTES + 1));
    expect(renderCacheStats()).toEqual({ entries: 0, bytes: 0 });
  });

  it('replacing a key does not double-count its bytes', () => {
    const key = cacheKeyFor('doc', 'dark', false);
    writeRenderCache(key, '<p>one</p>');
    const before = renderCacheStats().bytes;
    writeRenderCache(key, '<p>two</p>');
    expect(renderCacheStats().bytes).toBe(before - '<p>one</p>'.length + '<p>two</p>'.length);
  });
});
