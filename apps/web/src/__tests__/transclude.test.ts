import { describe, it, expect } from 'vitest';
import {
  expandTransclusions,
  extractSection,
  findTransclusionTarget,
  hasTransclusion,
  resolveTransclusionFromFiles,
} from '@/lib/markdown/transclude';

const NOTES: Record<string, string> = {
  intro: '# Intro\nWelcome.\n\n## Details\nThe details.\n\n## Other\nElse.',
  loop: 'before ![[loop]] after',
  uses: 'see ![[intro#Details]] done',
};
const resolve = async (name: string, heading?: string) => {
  const md = NOTES[name.toLowerCase()];
  if (md == null) return null;
  return heading ? extractSection(md, heading) : md;
};

describe('transclusion', () => {
  it('detects ![[...]] but not plain [[...]]', () => {
    expect(hasTransclusion('a ![[x]] b')).toBe(true);
    expect(hasTransclusion('a [[x]] b')).toBe(false);
  });

  it('embeds a whole note', async () => {
    const out = await expandTransclusions('Top\n![[intro]]\nBottom', resolve);
    expect(out).toContain('# Intro');
    expect(out).toContain('The details.');
    expect(out.startsWith('Top')).toBe(true);
    expect(out.trimEnd().endsWith('Bottom')).toBe(true);
  });

  it('embeds a single section via #heading', async () => {
    const out = await expandTransclusions('![[intro#Details]]', resolve);
    expect(out).toContain('## Details');
    expect(out).toContain('The details.');
    expect(out).not.toContain('Welcome.');
    expect(out).not.toContain('## Other');
  });

  it('expands nested transclusions', async () => {
    const out = await expandTransclusions('![[uses]]', resolve);
    expect(out).toContain('The details.');
  });

  it('guards against cycles', async () => {
    const out = await expandTransclusions('![[loop]]', resolve);
    expect(out).toContain('circular embed');
  });

  it('flags a missing note', async () => {
    const out = await expandTransclusions('![[nope]]', resolve);
    expect(out).toContain('Embedded note not found: nope');
  });
});

describe('shared-file transclusion resolution (collab guests)', () => {
  const files = [
    { id: 'f1', filename: 'intro.md', displayName: 'Intro', content: 'STALE db copy' },
    { id: 'f2', filename: 'b.md', displayName: 'Beta', content: 'Beta body' },
  ];
  const live: Record<string, string | undefined> = {
    f1: '# Intro\nWelcome.\n\n## Details\nThe live shared details.',
    f2: 'Beta body',
  };
  const read = (id: string) => live[id];

  it('matches by display name, filename, or name.md (case-insensitive)', () => {
    expect(findTransclusionTarget(files, 'Intro')?.id).toBe('f1');
    expect(findTransclusionTarget(files, 'INTRO.MD')?.id).toBe('f1');
    expect(findTransclusionTarget(files, 'b')?.id).toBe('f2');
    expect(findTransclusionTarget(files, 'beta')?.id).toBe('f2');
    expect(findTransclusionTarget(files, 'missing')).toBeUndefined();
  });

  it('resolves content from the shared reader, not the local file row', () => {
    const out = resolveTransclusionFromFiles(files, read, 'intro');
    expect(out).toContain('The live shared details.');
    expect(out).not.toContain('STALE db copy');
  });

  it('extracts a #heading section from the shared content', () => {
    const out = resolveTransclusionFromFiles(files, read, 'intro', 'Details');
    expect(out).toContain('## Details');
    expect(out).toContain('The live shared details.');
    expect(out).not.toContain('Welcome.');
  });

  it('returns null for an unknown note and empty for an unseeded Y.Text', () => {
    expect(resolveTransclusionFromFiles(files, read, 'nope')).toBeNull();
    const empty = resolveTransclusionFromFiles(
      [{ id: 'f3', filename: 'c.md', displayName: 'Gamma' }],
      () => undefined,
      'gamma',
    );
    expect(empty).toBe('');
  });
});
