import { describe, it, expect } from 'vitest';
import {
  expandTransclusions,
  expandTransclusionsTracked,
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


describe('tracked transclusion task origins', () => {
  const sources: Record<string, { fileId: string; content: string }> = {
    inner: {
      fileId: 'inner-id',
      content: '# Inner\n\n- [ ] inner task',
    },
    sectioned: {
      fileId: 'sectioned-id',
      content: '# Sectioned\n\n- [ ] outside\n\n## Target\n\n- [ ] inside\n\n## Other\n\n- [ ] other',
    },
    mid: {
      fileId: 'mid-id',
      content: '# Mid\n\n![[deep]]',
    },
    deep: {
      fileId: 'deep-id',
      content: '# Deep\n\n- [ ] deep task',
    },
  };
  const resolveSource = async (name: string) => {
    const found = sources[name.toLowerCase()];
    return found ? { ...found } : null;
  };

  it('maps rendered tasks to their root and embedded source offsets', async () => {
    const outer = '- [ ] before\n\n![[inner]]\n\n- [ ] after';
    const { markdown, taskOrigins } = await expandTransclusionsTracked(outer, resolveSource);
    expect(markdown).toContain('inner task');
    expect(taskOrigins).toEqual([
      { sourceId: null, offset: outer.indexOf('[ ] before') + 1 },
      { sourceId: 'inner-id', offset: sources.inner.content.indexOf('[ ] inner task') + 1 },
      { sourceId: null, offset: outer.indexOf('[ ] after') + 1 },
    ]);
  });

  it('keeps #heading task offsets in the full source file', async () => {
    const outer = '![[sectioned#Target]]\n\n- [ ] root';
    const { markdown, taskOrigins } = await expandTransclusionsTracked(outer, resolveSource);
    expect(markdown).toContain('- [ ] inside');
    expect(markdown).not.toContain('- [ ] outside');
    expect(taskOrigins).toEqual([
      { sourceId: 'sectioned-id', offset: sources.sectioned.content.indexOf('[ ] inside') + 1 },
      { sourceId: null, offset: outer.indexOf('[ ] root') + 1 },
    ]);
  });

  it('follows nested transclusions to the deepest source', async () => {
    const outer = '![[mid]]\n- [ ] outer';
    const { taskOrigins } = await expandTransclusionsTracked(outer, resolveSource);
    expect(taskOrigins).toEqual([
      { sourceId: 'deep-id', offset: sources.deep.content.indexOf('[ ] deep task') + 1 },
      { sourceId: null, offset: outer.indexOf('[ ] outer') + 1 },
    ]);
  });

  it('shifts root origins by stripping offset and ignores synthetic embeds', async () => {
    const fullRoot = '---\ntitle: x\n---\n# Root\n\n- [ ] root task\n\n![[missing]]\n\n- [ ] second';
    const stripped = fullRoot.slice(fullRoot.indexOf('# Root'));
    const rootOffset = fullRoot.length - stripped.length;
    const { taskOrigins } = await expandTransclusionsTracked(stripped, resolveSource, { rootOffset });
    expect(taskOrigins).toEqual([
      { sourceId: null, offset: fullRoot.indexOf('[ ] root task') + 1 },
      { sourceId: null, offset: fullRoot.indexOf('[ ] second') + 1 },
    ]);
  });
});
