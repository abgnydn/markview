// @vitest-environment node
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  createProvider: vi.fn(),
  readFilesFromYDoc: vi.fn<() => Array<{ id: string; filename: string; displayName: string; order: number }>>(() => []),
  readWorkspaceTitle: vi.fn(() => 'Empty Workspace'),
  readFileContent: vi.fn<(ydoc: unknown, fileId: string) => string>(() => ''),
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

function makeDoc(metaInitiallyPresent: boolean) {
  let metaPresent = metaInitiallyPresent;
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
    has: (key: string) => metaPresent && (key === 'title' || key === 'createdAt'),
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
    emitUpdate: () => {
      for (const handler of handlers.get('update') ?? []) handler();
    },
    emitFiles: () => { for (const cb of fileObservers) cb(); },
    setMetaPresent: (value: boolean) => { metaPresent = value; },
    getArray: (name: string) => (name === 'files' ? fileList : {}),
    getMap: (name: string) => (name === 'meta' ? meta : contents),
  };
}

function makeSession(metaInitiallyPresent = false) {
  const ydoc = makeDoc(metaInitiallyPresent);
  const awareness = {
    clientID: 1,
    getStates: () => new Map(),
    getLocalState: () => null,
    setLocalStateField: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  };
  const provider = { awareness, connect: vi.fn(), disconnect: vi.fn() };
  const destroy = vi.fn();
  return { ydoc, provider, destroy, session: { ydoc, provider, destroy, roomId: 'mkv-test' } };
}

const FILE_A = { id: 'f1', filename: 'a.md', displayName: 'a', order: 0 };
const FILE_B = { id: 'f2', filename: 'b.md', displayName: 'b', order: 0 };

describe('collab empty workspace handling', () => {
  beforeEach(() => {
    h.createProvider.mockReset();
    h.readFilesFromYDoc.mockReset().mockReturnValue([]);
    h.readWorkspaceTitle.mockReset().mockReturnValue('Empty Workspace');
    h.readFileContent.mockReset().mockReturnValue('');
    useCollabStore.setState({
      isActive: false,
      isHost: false,
      isConnecting: false,
      hostDisconnected: false,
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

  it('joins an empty shared workspace once host metadata syncs', async () => {
    vi.useFakeTimers();
    try {
      const s = makeSession(false);
      h.createProvider.mockReturnValue(s.session);
      const join = useCollabStore.getState().joinRoom('mkv-empty', 'Guest');
      const outcome = join.then(() => 'ok', (err: Error) => err.message);
      await vi.advanceTimersByTimeAsync(0);
      expect(useCollabStore.getState().isConnecting).toBe(true);

      s.ydoc.setMetaPresent(true);
      s.ydoc.emitUpdate();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await outcome).toBe('ok');

      const state = useCollabStore.getState();
      expect(state.isActive).toBe(true);
      expect(state.isHost).toBe(false);
      expect(state.syncedFiles).toEqual([]);
      expect(state.syncedActiveFileId).toBeNull();
      expect(state.syncedActiveFileContent).toBeNull();
      expect(state.syncedTitle).toBe('Empty Workspace');
      state.leaveSession();
    } finally {
      vi.useRealTimers();
    }
  });

  it('adopts the first shared file when the guest had none and the host adds one', async () => {
    const s = makeSession();
    h.createProvider.mockReturnValue(s.session);
    h.readFilesFromYDoc.mockReturnValue([FILE_A]);
    h.readFileContent.mockReturnValue('one');
    await useCollabStore.getState().joinRoom('mkv-test', 'Guest');

    // Host deletes the only file: guest drops to the empty state.
    h.readFilesFromYDoc.mockReturnValue([]);
    s.ydoc.emitFiles();
    expect(useCollabStore.getState().syncedActiveFileId).toBeNull();
    expect(useCollabStore.getState().syncedActiveFileContent).toBeNull();

    // Host adds a file again: guest must open it rather than stay blank.
    h.readFilesFromYDoc.mockReturnValue([FILE_B]);
    h.readFileContent.mockReturnValue('two');
    s.ydoc.emitFiles();
    const state = useCollabStore.getState();
    expect(state.syncedFiles).toEqual([FILE_B]);
    expect(state.syncedActiveFileId).toBe('f2');
    expect(state.syncedActiveFileContent).toBe('two');
    state.leaveSession();
  });
});
