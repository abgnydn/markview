// @vitest-environment node
// SPDX-License-Identifier: Apache-2.0

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');

describe('Cloudflare Pages missing-asset handling', () => {
  it('places a 404 page under assets/ so unmatched asset paths return 404 no-store', () => {
    const asset404 = path.join(publicDir, 'assets', '404.html');
    expect(fs.existsSync(asset404)).toBe(true);
    const html = fs.readFileSync(asset404, 'utf8');
    expect(html.toLowerCase()).toContain('<!doctype html>');
    expect(html).toContain('404');
  });

  it('does not disable root SPA fallback with a top-level 404.html', () => {
    expect(fs.existsSync(path.join(publicDir, '404.html'))).toBe(false);
  });

  it('does not rely on unsupported 404 rewrites or catch-all rewrites in _redirects', () => {
    const redirects = path.join(publicDir, '_redirects');
    if (!fs.existsSync(redirects)) return;
    const rules = fs.readFileSync(redirects, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('#'));
    // Cloudflare Pages _redirects only supports 200/301/302/303/307/308;
    // 404 rules are silently ignored, leaving missing assets on the SPA
    // fallback where /assets/* immutable caching poisons the edge cache.
    expect(rules.some((line) => /\/assets\//.test(line))).toBe(false);
    expect(rules.some((line) => /\b404\b/.test(line))).toBe(false);
  });
});
