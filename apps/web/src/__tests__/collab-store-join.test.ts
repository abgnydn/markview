// @vitest-environment node
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  createProvider: vi.fn(),
  readFilesFromYDoc: vi.fn<() => Array<{ id: string; filename: string; displayName: string; order: number }>>(() => []),
  readWorkspaceTitle: vi.fn(() => 'Shared Workspace'),
  readFileContent: vi.fn(() => 'hello'),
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
  const fileList = { observe: vi.fn(), unobserve: vi.fn() };
  const contents = { observeDeep: vi.fn(), unobserveDeep: vi.fn() };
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
    getArray: () => fileList,
    getMap: () => contents,
  };
}

function makeSession() {
  const ydoc = makeDoc();
  const awareness = {
    clientID: 1,
    getStates: () => new Map<number, unknown>(),
    getLocalState: () => null,
    setLocalStateField: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  };
  const provider = { awareness };
  const destroy = vi.fn();
  return { ydoc, provider, destroy, session: { ydoc, provider, destroy, roomId: 'mkv-test' } };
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

  it('resets isConnecting and rethrows when the provider cannot start', async () => {
    h.createProvider.mockImplementation(() => {
      throw new Error('webrtc unavailable');
    });
    await expect(
      useCollabStore.getState().joinRoom('mkv-test', 'Guest'),
    ).rejects.toThrow('webrtc unavailable');
    expect(useCollabStore.getState().isConnecting).toBe(false);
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
});
