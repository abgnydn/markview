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
    updateFile: vi.fn(async (_id: string, _patch: { content?: string }) => 1),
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
      update: h.updateFile,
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

function makeLocalAwarenessSession() {
  const ydoc = new Y.Doc();
  let local: unknown = null;
  const awareness = {
    clientID: 1,
    getStates: () => new Map<number, unknown>(),
    getLocalState: () => local,
    setLocalStateField: (field: string, value: unknown) => {
      local = { ...(local as Record<string, unknown> | null), [field]: value };
    },
    on: vi.fn(),
    off: vi.fn(),
  };
  const provider = { awareness };
  const destroy = vi.fn(() => { ydoc.destroy(); });
  return {
    getLocalState: () => local as { user?: { name?: string; activeFileId?: string | null; host?: boolean } } | null,
    session: { ydoc, provider, destroy, roomId: 'mkv-test' },
  };
}

function makeAwarenessSession() {
  const ydoc = new Y.Doc();
  const states = new Map<number, unknown>();
  const listeners = new Set<() => void>();
  const awareness = {
    clientID: 1,
    getStates: () => states,
    getLocalState: () => null,
    setLocalStateField: vi.fn(),
    on: (_event: string, cb: () => void) => { listeners.add(cb); },
    off: (_event: string, cb: () => void) => { listeners.delete(cb); },
  };
  const provider = { awareness };
  const destroy = vi.fn(() => { ydoc.destroy(); });
  return {
    ydoc,
    provider,
    destroy,
    states,
    emitAwareness: () => { for (const cb of listeners) cb(); },
    session: { ydoc, provider, destroy, roomId: 'mkv-test' },
  };
}

describe('collab store host live sync', () => {
  beforeEach(() => {
    h.createProvider.mockReset();
    h.updateFile.mockClear();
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
      contentRevision: 0,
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

  it('keeps the host’s active file in awareness when the host renames themselves', async () => {
    const s = makeLocalAwarenessSession();
    h.createProvider.mockReturnValue(s.session);
    h.ws.activeFileId = 'f2';
    await useCollabStore.getState().shareWorkspace('ws1');

    let user = s.getLocalState()?.user;
    expect(user?.activeFileId).toBe('f2');
    expect(user?.host).toBe(true);

    useCollabStore.getState().setLocalUserName('Hosty');
    user = s.getLocalState()?.user;
    expect(user?.name).toBe('Hosty');
    expect(user?.host).toBe(true);
    // Old code re-broadcast the guest-only syncedActiveFileId (null).
    expect(user?.activeFileId).toBe('f2');

    useCollabStore.getState().leaveSession();
  });

  it('re-applies live shared content when the host switches to a file with unflushed edits', async () => {
    const s = makeSession();
    h.createProvider.mockReturnValue(s.session);
    await useCollabStore.getState().shareWorkspace('ws1');

    // A guest edit lands in f2's Y.Text while the host's IndexedDB row
    // still holds the stale pre-edit snapshot (mirror-to-db flush is
    // debounced 800ms).
    (s.ydoc.getMap('contents').get('f2') as Y.Text).insert(3, ' LIVE');

    // Host switches to f2: setActiveFile commits the stale db snapshot...
    h.ws.activeFileId = 'f2';
    h.ws.activeFileContent = 'two';
    // ...and the workspace-store subscriber fires for the active-file change.
    for (const cb of h.wsListeners) cb(h.ws, { activeFileId: 'f1', activeFileContent: 'one' });

    expect(h.ws.activeFileContent).toBe('two LIVE');
    useCollabStore.getState().leaveSession();
  });

  it('flushes dirty host edits immediately when the tab becomes hidden', async () => {
    const s = makeSession();
    h.createProvider.mockReturnValue(s.session);
    const original = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    const visibility = { value: 'hidden' as DocumentVisibilityState };
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility.value });
    try {
      await useCollabStore.getState().shareWorkspace('ws1');
      (s.ydoc.getMap('contents').get('f2') as Y.Text).insert(3, ' HIDDEN-EDIT');
      expect(h.updateFile).not.toHaveBeenCalled();

      document.dispatchEvent(new Event('visibilitychange'));
      expect(h.updateFile).toHaveBeenCalledWith('f2', { content: 'two HIDDEN-EDIT' });

      // A visible event does nothing; the dirty set was already flushed.
      h.updateFile.mockClear();
      visibility.value = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
      expect(h.updateFile).not.toHaveBeenCalled();

      // Leaving the session removes the listener.
      useCollabStore.getState().leaveSession();
      h.updateFile.mockClear();
      visibility.value = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));
      expect(h.updateFile).not.toHaveBeenCalled();
    } finally {
      useCollabStore.getState().leaveSession();
      if (original) Object.defineProperty(document, 'visibilityState', original);
      else delete (document as unknown as { visibilityState?: string }).visibilityState;
    }
  });

  it('bumps contentRevision when a shared file changes for transclusion views', async () => {
    const s = makeSession();
    h.createProvider.mockReturnValue(s.session);
    await useCollabStore.getState().shareWorkspace('ws1');
    const before = useCollabStore.getState().contentRevision;

    (s.ydoc.getMap('contents').get('f2') as Y.Text).insert(3, ' LIVE');
    await vi.waitFor(() => {
      expect(useCollabStore.getState().contentRevision).toBe(before + 1);
    });

    useCollabStore.getState().leaveSession();
    expect(useCollabStore.getState().contentRevision).toBe(0);
  });

  it('announces when guests join, rename, and leave the session', async () => {
    const s = makeAwarenessSession();
    h.createProvider.mockReturnValue(s.session);
    const toasts: string[] = [];
    const onToast = (e: Event) => {
      const message = (e as CustomEvent<{ message?: string }>).detail?.message;
      if (message) toasts.push(message);
    };
    window.addEventListener('markview:toast', onToast);
    try {
      await useCollabStore.getState().shareWorkspace('ws1');

      s.states.set(2, { user: { name: 'Ada', color: '#818cf8', activeFileId: 'f1' } });
      s.emitAwareness();
      expect(useCollabStore.getState().peers).toHaveLength(1);
      expect(toasts).toEqual(['Ada joined the session.']);

      // A rename updates the stored name without re-announcing a join.
      s.states.set(2, { user: { name: 'Ada L.', color: '#818cf8', activeFileId: 'f1' } });
      s.emitAwareness();
      expect(toasts).toEqual(['Ada joined the session.']);

      // A second guest joins, then both leave.
      s.states.set(3, { user: { name: 'Grace', color: '#34d399', activeFileId: 'f2' } });
      s.emitAwareness();
      expect(toasts).toEqual(['Ada joined the session.', 'Grace joined the session.']);

      s.states.delete(2);
      s.states.delete(3);
      s.emitAwareness();
      expect(useCollabStore.getState().peers).toHaveLength(0);
      expect(toasts).toEqual([
        'Ada joined the session.',
        'Grace joined the session.',
        'Ada L., Grace left the session.',
      ]);

      useCollabStore.getState().leaveSession();
    } finally {
      window.removeEventListener('markview:toast', onToast);
    }
  });

  it('coalesces simultaneous joins and leaves into one toast', async () => {
    const s = makeAwarenessSession();
    h.createProvider.mockReturnValue(s.session);
    const toasts: string[] = [];
    const onToast = (e: Event) => {
      const message = (e as CustomEvent<{ message?: string }>).detail?.message;
      if (message) toasts.push(message);
    };
    window.addEventListener('markview:toast', onToast);
    try {
      await useCollabStore.getState().shareWorkspace('ws1');

      // Two guests arrive in the same awareness tick → one combined toast.
      s.states.set(2, { user: { name: 'Ada', color: '#818cf8', activeFileId: 'f1' } });
      s.states.set(3, { user: { name: 'Grace', color: '#34d399', activeFileId: 'f1' } });
      s.emitAwareness();
      expect(toasts).toEqual(['Ada, Grace joined the session.']);

      // Ada leaves while Lin joins in the same tick → one message, both facts.
      s.states.delete(2);
      s.states.set(4, { user: { name: 'Lin', color: '#fbbf24', activeFileId: 'f2' } });
      s.emitAwareness();
      expect(toasts[1]).toBe('Lin joined the session. Ada left the session.');

      // Grace and Lin leave together.
      s.states.delete(3);
      s.states.delete(4);
      s.emitAwareness();
      expect(toasts[2]).toBe('Grace, Lin left the session.');
      expect(toasts).toHaveLength(3);

      useCollabStore.getState().leaveSession();
    } finally {
      window.removeEventListener('markview:toast', onToast);
    }
  });
});
