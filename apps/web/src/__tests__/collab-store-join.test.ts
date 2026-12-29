// @vitest-environment node
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  createProvider: vi.fn(),
  readFilesFromYDoc: vi.fn<() => Array<{ id: string; filename: string; displayName: string; order: number }>>(() => []),
  readWorkspaceTitle: vi.fn(() => 'Shared Workspace'),
  readFileContent: vi.fn<(ydoc: unknown, fileId: string) => string>(() => 'hello'),
}));

vi.mock('@/lib/collab/y-provider', () => ({
  createProvider: h.createProvider,
  readFilesFromYDoc: h.readFilesFromYDoc,
  readWorkspaceTitle: h.readWorkspaceTitle,
  readFileContent: h.readFileContent,
}));

vi.mock('@/lib/storage/db', () => ({
  db: { files: { update: vi.fn(async () => 1) }, workspaces: { get: vi.fn() } },
}));

import { useCollabStore } from '@/stores/collab-store';

function makeDoc() {
  const handlers = new Map<string, Set<(...args: unknown[]) => void>>();
  const fileObservers = new Set<() => void>();
  const metaObservers = new Set<() => void>();
  const contentObservers = new Set<() => void>();
  const fileList = {
    observe: (cb: () => void) => { fileObservers.add(cb); },
    unobserve: (cb: () => void) => { fileObservers.delete(cb); },
  };
  const meta = {
    observe: (cb: () => void) => { metaObservers.add(cb); },
    unobserve: (cb: () => void) => { metaObservers.delete(cb); },
    has: (_key: string) => false,
  };
  const contents = {
    observeDeep: (cb: () => void) => { contentObservers.add(cb); },
    unobserveDeep: (cb: () => void) => { contentObservers.delete(cb); },
  };
  return {
    on: (event: string, handler: (...args: unknown[]) => void) => {
      let set = handlers.get(event);
      if (!set) { set = new Set(); handlers.set(event, set); }
      set.add(handler);
    },
    off: (event: string, handler: (...args: unknown[]) => void) => {
      handlers.get(event)?.delete(handler);
    },
    emit: (event: string) => {
      for (const handler of handlers.get(event) ?? []) handler();
    },
    emitFiles: () => { for (const cb of fileObservers) cb(); },
    emitMeta: () => { for (const cb of metaObservers) cb(); },
    emitContents: () => { for (const cb of contentObservers) cb(); },
    getArray: (name: string) => (name === 'files' ? fileList : {}),
    getMap: (name: string) => (name === 'meta' ? meta : contents),
  };
}

function makeSession() {
  const ydoc = makeDoc();
  const states = new Map<number, unknown>();
  const awarenessListeners = new Set<() => void>();
  const awareness = {
    clientID: 1,
    getStates: () => states,
    getLocalState: () => null,
    setLocalStateField: vi.fn(),
    on: (_event: string, cb: () => void) => { awarenessListeners.add(cb); },
    off: (_event: string, cb: () => void) => { awarenessListeners.delete(cb); },
  };
  const provider = { awareness, connect: vi.fn(), disconnect: vi.fn() };
  const destroy = vi.fn();
  return {
    ydoc,
    provider,
    destroy,
    states,
    emitAwareness: () => { for (const cb of awarenessListeners) cb(); },
    session: { ydoc, provider, destroy, roomId: 'mkv-test' },
  };
}

describe('collab store joinRoom', () => {
  beforeEach(() => {
    h.createProvider.mockReset();
    h.readFilesFromYDoc.mockReset().mockReturnValue([]);
    h.readWorkspaceTitle.mockReset().mockReturnValue('Shared Workspace');
    h.readFileContent.mockReset().mockReturnValue('hello');
    useCollabStore.setState({
      isActive: false,
      isHost: false,
      isConnecting: false,
      hostDisconnected: false,
      contentRevision: 0,
      roomId: null,
      shareUrl: null,
      peers: [],
      syncedTitle: null,
      syncedFiles: [],
      syncedActiveFileId: null,
      syncedActiveFileContent: null,
      followHost: false,
      _session: null,
      _unsubAwareness: null,
      _unsubFiles: null,
    });
  });

  it('resets isConnecting and rethrows when the provider cannot start', async () => {
    h.createProvider.mockImplementation(() => {
      throw new Error('webrtc unavailable');
    });
    await expect(
      useCollabStore.getState().joinRoom('mkv-test', 'Guest'),
    ).rejects.toThrow('webrtc unavailable');
    expect(useCollabStore.getState().isConnecting).toBe(false);
  });

  it('ignores concurrent joinRoom calls while a connection is pending', async () => {
    vi.useFakeTimers();
    try {
      const s = makeSession();
      h.createProvider.mockReturnValue(s.session);
      h.readFilesFromYDoc.mockReturnValue([]);
      const first = useCollabStore.getState().joinRoom('mkv-test', 'Guest');
      const second = useCollabStore.getState().joinRoom('mkv-test', 'Guest');
      await vi.advanceTimersByTimeAsync(0);
      expect(h.createProvider).toHaveBeenCalledTimes(1);
      expect(useCollabStore.getState().isConnecting).toBe(true);

      const files = [{ id: 'f1', filename: 'a.md', displayName: 'a', order: 0 }];
      h.readFilesFromYDoc.mockReturnValue(files);
      s.ydoc.emit('update');
      await Promise.all([first, second]);
      expect(h.createProvider).toHaveBeenCalledTimes(1);
      expect(useCollabStore.getState().isActive).toBe(true);
      expect(useCollabStore.getState().syncedFiles).toEqual(files);
      useCollabStore.getState().leaveSession();
    } finally {
      vi.useRealTimers();
    }
  });

  it('fails honestly and clears isConnecting when no data arrives within 10s', async () => {
    vi.useFakeTimers();
    try {
      const s = makeSession();
      h.createProvider.mockReturnValue(s.session);
      const join = useCollabStore.getState().joinRoom('mkv-test', 'Guest');
      // Attach the rejection expectation before advancing timers so the
      // rejection is handled the moment the 10s timeout fires.
      const rejection = expect(join).rejects.toThrow('room-empty');
      expect(useCollabStore.getState().isConnecting).toBe(true);

      await vi.advanceTimersByTimeAsync(10_000);
      await rejection;
      expect(s.destroy).toHaveBeenCalledTimes(1);
      expect(useCollabStore.getState().isConnecting).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('resolves as soon as files arrive and clears the 10s timer', async () => {
    vi.useFakeTimers();
    try {
      const s = makeSession();
      h.createProvider.mockReturnValue(s.session);
      const files = [{ id: 'f1', filename: 'a.md', displayName: 'a', order: 0 }];
      h.readFilesFromYDoc.mockReturnValue([]);
      const join = useCollabStore.getState().joinRoom('mkv-test', 'Guest');

      h.readFilesFromYDoc.mockReturnValue(files);
      s.ydoc.emit('update');
      await join;

      const state = useCollabStore.getState();
      expect(state.isActive).toBe(true);
      expect(state.isHost).toBe(false);
      expect(state.syncedFiles).toEqual(files);
      expect(state.syncedActiveFileId).toBe('f1');
      expect(state.syncedActiveFileContent).toBe('hello');
      // No stray timeout left behind to fire into a live session.
      expect(vi.getTimerCount()).toBe(0);

      state.leaveSession();
      expect(s.destroy).toHaveBeenCalledTimes(1);
      expect(useCollabStore.getState().isActive).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('follows host title renames and falls back when the viewed file is deleted', async () => {
    vi.useFakeTimers();
    try {
      const s = makeSession();
      h.createProvider.mockReturnValue(s.session);
      const files = [
        { id: 'f1', filename: 'a.md', displayName: 'a', order: 0 },
        { id: 'f2', filename: 'b.md', displayName: 'b', order: 1 },
      ];
      h.readFilesFromYDoc.mockReturnValue([]);
      h.readFileContent.mockReturnValue('one');
      const join = useCollabStore.getState().joinRoom('mkv-test', 'Guest');
      h.readFilesFromYDoc.mockReturnValue(files);
      s.ydoc.emit('update');
      await join;

      // Host renames the workspace → meta observer updates syncedTitle.
      h.readWorkspaceTitle.mockReturnValue('Renamed Room');
      s.ydoc.emitMeta();
      expect(useCollabStore.getState().syncedTitle).toBe('Renamed Room');

      // Host deletes the file the guest is viewing → fall back to the next
      // shared file instead of leaving a blank pane.
      h.readFilesFromYDoc.mockReturnValue([files[1]!]);
      h.readFileContent.mockReturnValue('two');
      s.ydoc.emitFiles();
      expect(useCollabStore.getState().syncedFiles).toEqual([files[1]]);
      expect(useCollabStore.getState().syncedActiveFileId).toBe('f2');
      expect(useCollabStore.getState().syncedActiveFileContent).toBe('two');

      // Host renames a file without removing the active one: the guest
      // stays on the same file.
      h.readFilesFromYDoc.mockReturnValue([{ ...files[1]!, displayName: 'B!' }]);
      s.ydoc.emitFiles();
      expect(useCollabStore.getState().syncedActiveFileId).toBe('f2');
      expect(useCollabStore.getState().syncedFiles[0]!.displayName).toBe('B!');

      useCollabStore.getState().leaveSession();
    } finally {
      vi.useRealTimers();
    }
  });

  it('lands the guest on the host\'s active file when awareness carries it', async () => {
    vi.useFakeTimers();
    try {
      const s = makeSession();
      h.createProvider.mockReturnValue(s.session);
      const files = [
        { id: 'f1', filename: 'a.md', displayName: 'a', order: 0 },
        { id: 'f2', filename: 'b.md', displayName: 'b', order: 1 },
      ];
      h.readFilesFromYDoc.mockReturnValue([]);
      h.readFileContent.mockReturnValue('one');
      const join = useCollabStore.getState().joinRoom('mkv-test', 'Guest');
      h.readFilesFromYDoc.mockReturnValue(files);
      s.ydoc.emit('update');
      await join;
      // Default start: the first shared file.
      expect(useCollabStore.getState().syncedActiveFileId).toBe('f1');

      // Host awareness arrives with its active file f2 → guest follows.
      s.states.set(2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f2' } });
      h.readFileContent.mockReturnValue('two');
      s.emitAwareness();
      expect(useCollabStore.getState().syncedActiveFileId).toBe('f2');
      expect(useCollabStore.getState().syncedActiveFileContent).toBe('two');
      expect(useCollabStore.getState().peers).toHaveLength(1);

      // A later host file switch doesn't yank the guest again.
      s.states.set(2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f1' } });
      h.readFileContent.mockReturnValue('one');
      s.emitAwareness();
      expect(useCollabStore.getState().syncedActiveFileId).toBe('f2');

      useCollabStore.getState().leaveSession();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not yank a guest who already picked a file before awareness arrives', async () => {
    vi.useFakeTimers();
    try {
      const s = makeSession();
      h.createProvider.mockReturnValue(s.session);
      const files = [
        { id: 'f1', filename: 'a.md', displayName: 'a', order: 0 },
        { id: 'f2', filename: 'b.md', displayName: 'b', order: 1 },
      ];
      h.readFilesFromYDoc.mockReturnValue([]);
      h.readFileContent.mockReturnValue('one');
      const join = useCollabStore.getState().joinRoom('mkv-test', 'Guest');
      h.readFilesFromYDoc.mockReturnValue(files);
      s.ydoc.emit('update');
      await join;

      // Guest picks f2 by hand before the host's awareness shows up.
      useCollabStore.setState({ syncedActiveFileId: 'f2', syncedActiveFileContent: 'two' });
      s.states.set(2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f1' } });
      s.emitAwareness();
      expect(useCollabStore.getState().syncedActiveFileId).toBe('f2');

      useCollabStore.getState().leaveSession();
    } finally {
      vi.useRealTimers();
    }
  });

  it('starts on the host\'s file when awareness is already present at join', async () => {
    vi.useFakeTimers();
    try {
      const s = makeSession();
      h.createProvider.mockReturnValue(s.session);
      const files = [
        { id: 'f1', filename: 'a.md', displayName: 'a', order: 0 },
        { id: 'f2', filename: 'b.md', displayName: 'b', order: 1 },
      ];
      h.readFilesFromYDoc.mockReturnValue([]);
      h.readFileContent.mockReturnValue('one');
      // Host awareness arrived while waiting for the doc sync.
      s.states.set(2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f2' } });
      const join = useCollabStore.getState().joinRoom('mkv-test', 'Guest');
      h.readFilesFromYDoc.mockReturnValue(files);
      h.readFileContent.mockReturnValue('two');
      s.ydoc.emit('update');
      await join;

      expect(useCollabStore.getState().syncedActiveFileId).toBe('f2');
      expect(useCollabStore.getState().syncedActiveFileContent).toBe('two');
      expect(useCollabStore.getState().peers).toHaveLength(1);

      useCollabStore.getState().leaveSession();
    } finally {
      vi.useRealTimers();
    }
  });

  it('coalesces rapid content updates into one reader refresh', async () => {
    vi.useFakeTimers();
    try {
      const s = makeSession();
      h.createProvider.mockReturnValue(s.session);
      const files = [{ id: 'f1', filename: 'a.md', displayName: 'a', order: 0 }];
      h.readFilesFromYDoc.mockReturnValue(files);
      h.readFileContent.mockReturnValue('one');
      await useCollabStore.getState().joinRoom('mkv-test', 'Guest');

      h.readFileContent.mockClear();
      h.readFileContent.mockReturnValue('two');
      // A peer typing fires one content event per keystroke; none of them
      // should hit the reader until the trailing coalesce timer fires.
      for (let i = 0; i < 10; i++) s.ydoc.emitContents();
      expect(h.readFileContent).not.toHaveBeenCalled();
      expect(useCollabStore.getState().syncedActiveFileContent).toBe('one');

      await vi.advanceTimersByTimeAsync(120);
      expect(h.readFileContent).toHaveBeenCalledTimes(1);
      expect(useCollabStore.getState().syncedActiveFileContent).toBe('two');

      // Leaving mid-burst clears the pending timer.
      s.ydoc.emitContents();
      useCollabStore.getState().leaveSession();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('bumps contentRevision when a non-active shared file changes', async () => {
    vi.useFakeTimers();
    try {
      const s = makeSession();
      h.createProvider.mockReturnValue(s.session);
      const files = [{ id: 'f1', filename: 'a.md', displayName: 'a', order: 0 }];
      h.readFilesFromYDoc.mockReturnValue(files);
      h.readFileContent.mockReturnValue('one');
      await useCollabStore.getState().joinRoom('mkv-test', 'Guest');

      const before = useCollabStore.getState().contentRevision;
      // Active file content is unchanged (the edit landed in an embedded file).
      h.readFileContent.mockReturnValue('one');
      s.ydoc.emitContents();
      expect(useCollabStore.getState().contentRevision).toBe(before);
      await vi.advanceTimersByTimeAsync(120);
      expect(useCollabStore.getState().contentRevision).toBe(before + 1);

      useCollabStore.getState().leaveSession();
      expect(useCollabStore.getState().contentRevision).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignores setSyncedActiveFile for a file id not in the shared list', async () => {
    const s = makeSession();
    h.createProvider.mockReturnValue(s.session);
    const files = [
      { id: 'f1', filename: 'a.md', displayName: 'a', order: 0 },
      { id: 'f2', filename: 'b.md', displayName: 'b', order: 1 },
    ];
    h.readFilesFromYDoc.mockReturnValue(files);
    h.readFileContent.mockImplementation((_doc: unknown, id: string) => (id === 'f1' ? 'one' : 'two'));
    await useCollabStore.getState().joinRoom('mkv-test', 'Guest');

    useCollabStore.getState().setSyncedActiveFile('missing');
    expect(useCollabStore.getState().syncedActiveFileId).toBe('f1');
    expect(useCollabStore.getState().syncedActiveFileContent).toBe('one');

    useCollabStore.getState().setSyncedActiveFile('f2');
    expect(useCollabStore.getState().syncedActiveFileId).toBe('f2');
    expect(useCollabStore.getState().syncedActiveFileContent).toBe('two');
    useCollabStore.getState().leaveSession();
  });

  it('saves every shared file with its live content, shared order, and display name', async () => {
    const s = makeSession();
    h.createProvider.mockReturnValue(s.session);
    // Deliberately not alphabetical: shared order must be preserved.
    const files = [
      { id: 'f1', filename: 'zz-notes.md', displayName: 'Meeting Notes', order: 0 },
      { id: 'f2', filename: 'aa-intro.md', displayName: 'Introduction', order: 1 },
    ];
    h.readFilesFromYDoc.mockReturnValue(files);
    h.readWorkspaceTitle.mockReturnValue('Team Handbook');
    h.readFileContent.mockImplementation((_doc: unknown, id: string) =>
      id === 'f1' ? 'alpha GUEST-EDIT' : 'beta',
    );
    await useCollabStore.getState().joinRoom('mkv-test', 'Guest');

    const { useWorkspaceStore } = await import('@/stores/workspace-store');
    const createWorkspace = vi.fn(async () => {});
    useWorkspaceStore.setState({ createWorkspace });

    const ok = await useCollabStore.getState().saveSessionCopy();

    expect(ok).toBe(true);
    expect(createWorkspace).toHaveBeenCalledWith('Team Handbook', [
      { filename: 'zz-notes.md', displayName: 'Meeting Notes', order: 0, content: 'alpha GUEST-EDIT' },
      { filename: 'aa-intro.md', displayName: 'Introduction', order: 1, content: 'beta' },
    ]);

    useCollabStore.getState().leaveSession();
  });

  it('does not create a workspace when there is nothing shared to save', async () => {
    const s = makeSession();
    h.createProvider.mockReturnValue(s.session);
    h.readFilesFromYDoc.mockReturnValue([
      { id: 'f1', filename: 'a.md', displayName: 'a', order: 0 },
    ]);
    await useCollabStore.getState().joinRoom('mkv-test', 'Guest');

    const { useWorkspaceStore } = await import('@/stores/workspace-store');
    const createWorkspace = vi.fn(async () => {});
    useWorkspaceStore.setState({ createWorkspace });
    h.readFilesFromYDoc.mockReturnValue([]);

    await expect(useCollabStore.getState().saveSessionCopy()).resolves.toBe(false);
    expect(createWorkspace).not.toHaveBeenCalled();

    useCollabStore.getState().leaveSession();
  });

  it('gives repeat saves a unique local title', async () => {
    const s = makeSession();
    h.createProvider.mockReturnValue(s.session);
    h.readFilesFromYDoc.mockReturnValue([
      { id: 'f1', filename: 'intro.md', displayName: 'Intro', order: 0 },
    ]);
    h.readWorkspaceTitle.mockReturnValue('Team Handbook');
    await useCollabStore.getState().joinRoom('mkv-test', 'Guest');

    const { useWorkspaceStore } = await import('@/stores/workspace-store');
    const createWorkspace = vi.fn(async () => {});
    const meta = (title: string) => ({
      id: `ws-${title}`,
      title,
      createdAt: new Date(),
      updatedAt: new Date(),
      fileCount: 1,
      totalSize: 5,
    });
    useWorkspaceStore.setState({ workspaces: [meta('Team Handbook')], createWorkspace });

    await useCollabStore.getState().saveSessionCopy();
    expect(createWorkspace).toHaveBeenLastCalledWith('Team Handbook (copy)', expect.anything());

    useWorkspaceStore.setState({
      workspaces: [meta('Team Handbook'), meta('Team Handbook (copy)')],
      createWorkspace,
    });
    await useCollabStore.getState().saveSessionCopy();
    expect(createWorkspace).toHaveBeenLastCalledWith('Team Handbook (copy 2)', expect.anything());

    useCollabStore.getState().leaveSession();
  });

  it('flags hostDisconnected when peers drop, clears it on return and on leave', async () => {
    const s = makeSession();
    h.createProvider.mockReturnValue(s.session);
    const files = [{ id: 'f1', filename: 'a.md', displayName: 'a', order: 0 }];
    h.readFilesFromYDoc.mockReturnValue(files);
    h.readFileContent.mockReturnValue('one');
    s.states.set(2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f1' } });

    await useCollabStore.getState().joinRoom('mkv-test', 'Guest');
    expect(useCollabStore.getState().hostDisconnected).toBe(false);

    // The host's awareness disappears: the doc is frozen on the last-synced copy.
    s.states.clear();
    s.emitAwareness();
    expect(useCollabStore.getState().hostDisconnected).toBe(true);

    // A peer is back (transient drop): the notice is cleared.
    s.states.set(2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f1' } });
    s.emitAwareness();
    expect(useCollabStore.getState().hostDisconnected).toBe(false);

    // Dropped again, then the guest leaves: the flag resets with the session.
    s.states.clear();
    s.emitAwareness();
    expect(useCollabStore.getState().hostDisconnected).toBe(true);
    useCollabStore.getState().leaveSession();
    expect(useCollabStore.getState().hostDisconnected).toBe(false);
  });

  it('reconnects by re-announcing while keeping the last-synced copy', async () => {
    vi.useFakeTimers();
    try {
      const s = makeSession();
      h.createProvider.mockReturnValue(s.session);
      const files = [{ id: 'f1', filename: 'a.md', displayName: 'a', order: 0 }];
      h.readFilesFromYDoc.mockReturnValue(files);
      h.readFileContent.mockReturnValue('one');
      s.states.set(2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f1' } });
      await useCollabStore.getState().joinRoom('mkv-test', 'Guest');
      s.states.clear();
      s.emitAwareness();
      expect(useCollabStore.getState().hostDisconnected).toBe(true);

      const reconnect = useCollabStore.getState().reconnectSession();
      expect(s.provider.disconnect).toHaveBeenCalledTimes(1);
      expect(s.provider.connect).toHaveBeenCalledTimes(1);
      expect(s.provider.awareness.setLocalStateField).toHaveBeenLastCalledWith(
        'user',
        expect.objectContaining({ name: 'Guest' }),
      );

      // Host returns → awareness brings the peer back → reconnect resolves true.
      s.states.set(2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f1' } });
      s.emitAwareness();
      await vi.advanceTimersByTimeAsync(200);
      await expect(reconnect).resolves.toBe(true);
      expect(useCollabStore.getState().hostDisconnected).toBe(false);

      // When a peer is already visible, reconnect is a no-op success.
      s.provider.disconnect.mockClear();
      await expect(useCollabStore.getState().reconnectSession()).resolves.toBe(true);
      expect(s.provider.disconnect).not.toHaveBeenCalled();

      useCollabStore.getState().leaveSession();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports failure when the host stays unreachable after reconnecting', async () => {
    vi.useFakeTimers();
    try {
      const s = makeSession();
      h.createProvider.mockReturnValue(s.session);
      h.readFilesFromYDoc.mockReturnValue([{ id: 'f1', filename: 'a.md', displayName: 'a', order: 0 }]);
      h.readFileContent.mockReturnValue('one');
      s.states.set(2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f1' } });
      await useCollabStore.getState().joinRoom('mkv-test', 'Guest');
      s.states.clear();
      s.emitAwareness();

      const reconnect = useCollabStore.getState().reconnectSession();
      await vi.advanceTimersByTimeAsync(6200);
      await expect(reconnect).resolves.toBe(false);
      // Still disconnected, and the last-synced copy is intact for Save a copy.
      expect(useCollabStore.getState().hostDisconnected).toBe(true);
      expect(useCollabStore.getState().syncedFiles).toHaveLength(1);
      expect(useCollabStore.getState().syncedActiveFileContent).toBe('one');

      useCollabStore.getState().leaveSession();
    } finally {
      vi.useRealTimers();
    }
  });

  it('follows the host\'s active file while "Follow host" is on', async () => {
    const s = makeSession();
    h.createProvider.mockReturnValue(s.session);
    const files = [
      { id: 'f1', filename: 'a.md', displayName: 'a', order: 0 },
      { id: 'f2', filename: 'b.md', displayName: 'b', order: 1 },
    ];
    h.readFilesFromYDoc.mockReturnValue(files);
    h.readFileContent.mockImplementation((_doc: unknown, id: string) => (id === 'f1' ? 'one' : 'two'));
    s.states.set(2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f2', host: true } });
    await useCollabStore.getState().joinRoom('mkv-test', 'Guest');
    expect(useCollabStore.getState().syncedActiveFileId).toBe('f2'); // lands on host's file

    // Follow-host defaults off: the host switching files doesn't move the guest.
    s.states.set(2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f1', host: true } });
    s.emitAwareness();
    expect(useCollabStore.getState().syncedActiveFileId).toBe('f2');

    // Enabling Follow host jumps to the host's current file immediately.
    useCollabStore.getState().setFollowHost(true);
    expect(useCollabStore.getState().followHost).toBe(true);
    expect(useCollabStore.getState().syncedActiveFileId).toBe('f1');
    expect(useCollabStore.getState().syncedActiveFileContent).toBe('one');

    // From now on the guest tracks the host's switches.
    s.states.set(2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f2', host: true } });
    s.emitAwareness();
    expect(useCollabStore.getState().syncedActiveFileId).toBe('f2');
    expect(useCollabStore.getState().syncedActiveFileContent).toBe('two');

    // A manual guest pick stops following and wins over later host moves.
    useCollabStore.getState().setSyncedActiveFile('f1');
    expect(useCollabStore.getState().followHost).toBe(false);
    s.states.set(2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f1', host: true } });
    s.emitAwareness();
    s.states.set(2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f2', host: true } });
    s.emitAwareness();
    expect(useCollabStore.getState().syncedActiveFileId).toBe('f1');

    useCollabStore.getState().leaveSession();
  });

  it('prefers the host\'s file over other guests\' files and turns off when disabled', async () => {
    const s = makeSession();
    h.createProvider.mockReturnValue(s.session);
    const files = [
      { id: 'f1', filename: 'a.md', displayName: 'a', order: 0 },
      { id: 'f2', filename: 'b.md', displayName: 'b', order: 1 },
    ];
    h.readFilesFromYDoc.mockReturnValue(files);
    h.readFileContent.mockImplementation((_doc: unknown, id: string) => (id === 'f1' ? 'one' : 'two'));
    // Another guest is listed before the host; only the host is flagged.
    s.states.set(2, { user: { name: 'Other', color: '#34d399', activeFileId: 'f1' } });
    s.states.set(3, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f2', host: true } });
    await useCollabStore.getState().joinRoom('mkv-test', 'Guest');
    expect(useCollabStore.getState().syncedActiveFileId).toBe('f2'); // host's file, not Other's

    useCollabStore.getState().setFollowHost(true);
    // Host and other guest swap files: the guest follows the host only.
    s.states.set(2, { user: { name: 'Other', color: '#34d399', activeFileId: 'f2' } });
    s.states.set(3, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f1', host: true } });
    s.emitAwareness();
    expect(useCollabStore.getState().syncedActiveFileId).toBe('f1');

    // Turning follow off stops tracking.
    useCollabStore.getState().setFollowHost(false);
    s.states.set(3, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f2', host: true } });
    s.emitAwareness();
    expect(useCollabStore.getState().syncedActiveFileId).toBe('f1');

    useCollabStore.getState().leaveSession();
  });
});
