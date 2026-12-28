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
import { toggleTaskInYText, toggleTaskInYTextAtOffset } from '@/lib/markdown/tasks';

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

describe('guest editing convergence', () => {
  it('streams guest edits to the host and converges concurrent edits', () => {
    const host = new Y.Doc();
    populateYDoc(host, 'Team', [fileA]);
    // What the guest receives through y-webrtc sync step 1/2.
    const guest = new Y.Doc();
    Y.applyUpdate(guest, Y.encodeStateAsUpdate(host));

    const hostText = host.getMap('contents').get('a') as Y.Text;
    const guestText = guest.getMap('contents').get('a') as Y.Text;

    // Guest types (what yCollab dispatches), then the update reaches the host.
    guestText.insert(5, ' from guest');
    Y.applyUpdate(host, Y.encodeStateAsUpdate(guest));
    expect(readFileContent(host, 'a')).toBe('alpha from guest');

    // Concurrent edits from both sides merge to the same text everywhere.
    guestText.insert(0, '> ');
    hostText.insert(hostText.length, ' ++');
    Y.applyUpdate(guest, Y.encodeStateAsUpdate(host));
    Y.applyUpdate(host, Y.encodeStateAsUpdate(guest));
    const merged = readFileContent(host, 'a')!;
    expect(merged).toContain('> alpha from guest');
    expect(merged).toContain('++');
    expect(readFileContent(guest, 'a')).toBe(merged);
  });

  it('propagates a guest reader task toggle to the host', () => {
    const host = new Y.Doc();
    populateYDoc(host, 'Team', [{ ...fileA, content: '- [ ] one\n- [x] two' }]);
    const guest = new Y.Doc();
    Y.applyUpdate(guest, Y.encodeStateAsUpdate(host));
    const guestText = guest.getMap('contents').get('a') as Y.Text;

    expect(toggleTaskInYText(guestText, 0, true)).toBe(true);
    Y.applyUpdate(host, Y.encodeStateAsUpdate(guest));
    expect(readFileContent(host, 'a')).toBe('- [x] one\n- [x] two');
    expect(toggleTaskInYText(guestText, 9, true)).toBe(false);
  });
});


describe('offset-addressed shared task toggling', () => {
  it('flips a task in the owning shared file and rejects unrelated offsets', () => {
    const host = new Y.Doc();
    populateYDoc(host, 'Team', [
      { ...fileA, content: '- [ ] outer\n- [ ] second' },
      { ...fileB, content: '# Inner\n\n- [ ] embedded' },
    ]);
    const guest = new Y.Doc();
    Y.applyUpdate(guest, Y.encodeStateAsUpdate(host));
    const guestInner = guest.getMap('contents').get('b') as Y.Text;
    const innerContent = '# Inner\n\n- [ ] embedded';
    const innerOffset = innerContent.indexOf('[ ]') + 1;
    expect(toggleTaskInYTextAtOffset(guestInner, innerOffset - 1, true)).toBe(false);
    expect(toggleTaskInYTextAtOffset(guestInner, innerOffset + 1, true)).toBe(false);
    expect(toggleTaskInYTextAtOffset(guestInner, innerOffset, true)).toBe(true);
    Y.applyUpdate(host, Y.encodeStateAsUpdate(guest));
    expect(readFileContent(host, 'b')).toBe('# Inner\n\n- [x] embedded');
    expect(readFileContent(host, 'a')).toBe('- [ ] outer\n- [ ] second');
  });
});
