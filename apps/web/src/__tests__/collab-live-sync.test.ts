// @vitest-environment node
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  populateYDoc,
  readFileContent,
  readFilesFromYDoc,
  readWorkspaceTitle,
  reconcileHostWorkspace,
} from '@/lib/collab/sync';

const fileA = { id: 'a', filename: 'a.md', displayName: 'A', content: 'alpha', order: 0 };
const fileB = { id: 'b', filename: 'b.md', displayName: 'B', content: 'beta', order: 1 };

describe('reconcileHostWorkspace', () => {
  it('is a no-op when title and file list already match', () => {
    const doc = new Y.Doc();
    populateYDoc(doc, 'Team', [fileA, fileB]);
    expect(
      reconcileHostWorkspace(
        doc,
        'Team',
        [
          { id: 'a', filename: 'a.md', displayName: 'A', order: 0 },
          { id: 'b', filename: 'b.md', displayName: 'B', order: 1 },
        ],
        new Map(),
      ),
    ).toBe(false);
  });

  it('adds new files with content, renames, reorders, removes, and renames the title', () => {
    const doc = new Y.Doc();
    populateYDoc(doc, 'Team', [fileA, fileB]);

    // Host edits b's shared text (CRDT source of truth) before reconcile.
    const contents = doc.getMap('contents');
    (contents.get('b') as Y.Text).insert(5, '!');

    const changed = reconcileHostWorkspace(
      doc,
      'Team Renamed',
      [
        { id: 'b', filename: 'b-renamed.md', displayName: 'B renamed', order: 0 },
        { id: 'c', filename: 'c.md', displayName: 'C', order: 1 },
      ],
      new Map([['c', 'gamma']]),
    );
    expect(changed).toBe(true);
    expect(readWorkspaceTitle(doc)).toBe('Team Renamed');
    expect(readFilesFromYDoc(doc)).toEqual([
      { id: 'b', filename: 'b-renamed.md', displayName: 'B renamed', order: 0 },
      { id: 'c', filename: 'c.md', displayName: 'C', order: 1 },
    ]);
    // Existing Y.Text is untouched (keeps the host's edit).
    expect(readFileContent(doc, 'b')).toBe('beta!');
    // New file gets a seeded Y.Text.
    expect(readFileContent(doc, 'c')).toBe('gamma');
    // Removed file loses its Y.Text.
    expect(readFileContent(doc, 'a')).toBeNull();
    expect(contents.has('a')).toBe(false);
  });

  it('updates only the title without touching file contents', () => {
    const doc = new Y.Doc();
    populateYDoc(doc, 'Team', [fileA]);
    const ytext = doc.getMap('contents').get('a') as Y.Text;
    ytext.insert(0, '> ');
    expect(
      reconcileHostWorkspace(
        doc,
        'Renamed',
        [{ id: 'a', filename: 'a.md', displayName: 'A', order: 0 }],
        new Map(),
      ),
    ).toBe(true);
    expect(readWorkspaceTitle(doc)).toBe('Renamed');
    expect(readFileContent(doc, 'a')).toBe('> alpha');
  });
});
