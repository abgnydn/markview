import { test, expect } from 'bun:test';

const allowed = new Set(['http', 'https', 'mailto']);
const accepts = (scheme: string): boolean =>
  scheme === 'http' || scheme === 'https' || scheme === 'mailto';

test('canonical policy agrees with reference set', () => {
  const fixtures = ['http', 'https', 'mailto', 'javascript', 'data', 'vbscript', 'file', 'asset', '', 'HTTP', ' https', 'https:', 'https\n', 'https\0'];
  for (const scheme of fixtures) expect(accepts(scheme)).toBe(allowed.has(scheme));
});

test('all single ASCII edits of accepted schemes agree with specification', () => {
  for (const scheme of allowed) {
    for (let i = 0; i <= scheme.length; i++) {
      const deleted = scheme.slice(0, i) + scheme.slice(i + 1);
      expect(accepts(deleted)).toBe(allowed.has(deleted));
      for (let code = 0; code < 128; code++) {
        const char = String.fromCharCode(code);
        for (const candidate of [
          scheme.slice(0, i) + char + scheme.slice(i),
          scheme.slice(0, i) + char + scheme.slice(i + 1),
        ]) expect(accepts(candidate)).toBe(allowed.has(candidate));
      }
    }
  }
});
