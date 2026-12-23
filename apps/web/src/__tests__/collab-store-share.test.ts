// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

const h = vi.hoisted(() => {
  const wsListeners = new Set<(state: unknown, prev: unknown) => void>();
  const ws = {
    activeWorkspaceId: 'ws1' as string | null,
    activeFileId: 'f1' as string | null,
    activeFileContent: 'one' as string | null,
    files: [] as Array<{ id: string; filename: string; displayName: string; order: number; size: number }>,
    workspaces: [] as Array<{ id: string; title: string }>,
  };
  return {
    createProvider: vi.fn(),
    dbWorkspaces: new Map<string, { title: string }>(),
    dbFiles: new Map<string, { content: string; workspaceId: string; order: number; filename: string; displayName: string }>(),
    ws,
    wsListeners,
    notifyWs: () => { for (const cb of wsListeners) cb(ws, ws); },
  };
});

vi.mock('@/lib/collab/y-provider', async () => {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  const sync = await vi.importActual<typeof import('@/lib/collab/sync')>('@/lib/collab/sync');
  return {
    createProvider: h.createProvider,
    populateYDoc: sync.populateYDoc,
    readFilesFromYDoc: sync.readFilesFromYDoc,
    readFileContent: sync.readFileContent,
    readWorkspaceTitle: sync.readWorkspaceTitle,
    reconcileHostWorkspace: sync.reconcileHostWorkspace,
  };
});

vi.mock('@/lib/storage/db', () => ({
  db: {
    workspaces: { get: vi.fn(async (id: string) => h.dbWorkspaces.get(id)) },
    files: {
      where: vi.fn(() => ({
        equals: vi.fn((wsId: string) => ({
          sortBy: vi.fn(async () =>
            Array.from(h.dbFiles.entries())
              .filter(([, f]) => f.workspaceId === wsId)
              .map(([id, f]) => ({ id, ...f }))
              .sort((a, b) => a.order - b.order),
          ),
        })),
      })),
      get: vi.fn(async (id: string) => h.dbFiles.get(id)),
      update: vi.fn(async () => 1),
    },
  },
}));

vi.mock('@/stores/workspace-store', () => ({
  useWorkspaceStore: {
    getState: () => h.ws,
    setState: (patch: Record<string, unknown>) => Object.assign(h.ws, patch),
    subscribe: (cb: (state: unknown, prev: unknown) => void) => {
      h.wsListeners.add(cb);
      return () => { h.wsListeners.delete(cb); };
    },
  },
}));

import { useCollabStore } from '@/stores/collab-store';
import * as sync from '@/lib/collab/sync';

function makeSession() {
  const ydoc = new Y.Doc();
  const awareness = {
    clientID: 1,
    getStates: () => new Map<number, unknown>(),
    getLocalState: () => null,
    setLocalStateField: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  };
  const provider = { awareness };
  const destroy = vi.fn(() => { ydoc.destroy(); });
  return { ydoc, provider, destroy, session: { ydoc, provider, destroy, roomId: 'mkv-test' } };
}

describe('collab store host live sync', () => {
  beforeEach(() => {
    h.createProvider.mockReset();
    h.dbWorkspaces.clear();
    h.dbFiles.clear();
    h.wsListeners.clear();
    h.dbWorkspaces.set('ws1', { title: 'Team' });
    h.dbFiles.set('f1', { content: 'one', workspaceId: 'ws1', order: 0, filename: 'a.md', displayName: 'A' });
    h.dbFiles.set('f2', { content: 'two', workspaceId: 'ws1', order: 1, filename: 'b.md', displayName: 'B' });
    h.ws.activeWorkspaceId = 'ws1';
    h.ws.activeFileId = 'f1';
    h.ws.activeFileContent = 'one';
    h.ws.workspaces = [{ id: 'ws1', title: 'Team' }];
    h.ws.files = [
      { id: 'f1', filename: 'a.md', displayName: 'A', order: 0, size: 3 },
      { id: 'f2', filename: 'b.md', displayName: 'B', order: 1, size: 3 },
    ];
    useCollabStore.setState({
      isActive: false,
      isHost: false,
      isConnecting: false,
      roomId: null,
      shareUrl: null,
      peers: [],
      syncedTitle: null,
      syncedFiles: [],
      syncedActiveFileId: null,
      syncedActiveFileContent: null,
      _session: null,
      _unsubAwareness: null,
      _unsubFiles: null,
    });
  });

  it('mirrors host add / rename / reorder / delete and title rename into the shared doc', async () => {
    const s = makeSession();
    h.createProvider.mockReturnValue(s.session);
    const url = await useCollabStore.getState().shareWorkspace('ws1');
    expect(url).toContain('?room=');
    expect(sync.readWorkspaceTitle(s.ydoc)).toBe('Team');
    expect(sync.readFilesFromYDoc(s.ydoc).map((f) => f.id)).toEqual(['f1', 'f2']);
    expect(sync.readFileContent(s.ydoc, 'f2')).toBe('two');

    // Host adds a third file and renames the workspace.
    h.dbFiles.set('f3', { content: 'three', workspaceId: 'ws1', order: 2, filename: 'c.md', displayName: 'C' });
    h.ws.files = [...h.ws.files, { id: 'f3', filename: 'c.md', displayName: 'C', order: 2, size: 5 }];
    h.ws.workspaces = [{ id: 'ws1', title: 'Team Renamed' }];
    h.notifyWs();
    await vi.waitFor(() => {
      expect(sync.readFilesFromYDoc(s.ydoc).map((f) => f.id)).toEqual(['f1', 'f2', 'f3']);
      expect(sync.readWorkspaceTitle(s.ydoc)).toBe('Team Renamed');
    });
    expect(sync.readFileContent(s.ydoc, 'f3')).toBe('three');

    // Host edits f2's shared text, then renames + reorders + deletes f1.
    (s.ydoc.getMap('contents').get('f2') as Y.Text).insert(3, '!');
    h.ws.files = [
      { id: 'f3', filename: 'c.md', displayName: 'C', order: 0, size: 5 },
      { id: 'f2', filename: 'b2.md', displayName: 'B2', order: 1, size: 3 },
    ];
    h.notifyWs();
    await vi.waitFor(() => {
      expect(sync.readFilesFromYDoc(s.ydoc)).toEqual([
        { id: 'f3', filename: 'c.md', displayName: 'C', order: 0 },
        { id: 'f2', filename: 'b2.md', displayName: 'B2', order: 1 },
      ]);
    });
    expect(sync.readFileContent(s.ydoc, 'f2')).toBe('two!');
    expect(sync.readFileContent(s.ydoc, 'f1')).toBeNull();

    // Store changes from a different workspace don't touch the shared doc.
    h.ws.activeWorkspaceId = 'ws2';
    h.ws.files = [];
    h.notifyWs();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(sync.readFilesFromYDoc(s.ydoc).map((f) => f.id)).toEqual(['f3', 'f2']);

    useCollabStore.getState().leaveSession();
    expect(s.destroy).toHaveBeenCalled();
  });
});
