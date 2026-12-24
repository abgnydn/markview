// @vitest-environment node
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';
import type { WebrtcProvider } from 'y-webrtc';
import { getConnectedPeers, onAwarenessChange } from '@/lib/collab/awareness';

function makeProvider(states: Map<number, unknown>) {
  const listeners = new Set<() => void>();
  const awareness = {
    clientID: 1,
    getStates: () => states,
    on: (_event: string, cb: () => void) => { listeners.add(cb); },
    off: (_event: string, cb: () => void) => { listeners.delete(cb); },
  };
  return {
    provider: { awareness } as unknown as WebrtcProvider,
    emit: () => { for (const cb of listeners) cb(); },
  };
}

describe('collab awareness peer change filtering', () => {
  it('notifies once per peer-list change, not per cursor move', () => {
    const states = new Map<number, unknown>([
      [1, { user: { name: 'Me', color: '#000', activeFileId: 'f1' } }],
      [2, { user: { name: 'Ada', color: '#818cf8', activeFileId: 'f1' } }],
    ]);
    const { provider, emit } = makeProvider(states);
    const cb = vi.fn();
    const unsub = onAwarenessChange(provider, cb);

    // First awareness event: peers changed from [] to [Ada].
    emit();
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0][0]).toEqual([
      { id: 2, name: 'Ada', color: '#818cf8', activeFileId: 'f1', isHost: false },
    ]);

    // Remote cursor updates fire awareness 'change' but don't alter the
    // peer list — must not re-render presence UI.
    for (let i = 0; i < 20; i++) {
      states.set(2, {
        user: { name: 'Ada', color: '#818cf8', activeFileId: 'f1' },
        cursor: { anchor: i },
      });
      emit();
    }
    expect(cb).toHaveBeenCalledTimes(1);

    // A real change (active file) notifies again.
    states.set(2, {
      user: { name: 'Ada', color: '#818cf8', activeFileId: 'f2' },
      cursor: { anchor: 20 },
    });
    emit();
    expect(cb).toHaveBeenCalledTimes(2);
    expect(cb.mock.calls[1][0][0].activeFileId).toBe('f2');

    // Peer leaving notifies with an empty list.
    states.delete(2);
    emit();
    expect(cb).toHaveBeenCalledTimes(3);
    expect(cb.mock.calls[2][0]).toEqual([]);

    // Unsubscribed handler no longer notifies.
    unsub();
    states.set(3, { user: { name: 'Grace', color: '#34d399', activeFileId: null } });
    emit();
    expect(cb).toHaveBeenCalledTimes(3);
  });

  it('notifies on the first event even when the peer list is empty', () => {
    const states = new Map<number, unknown>([
      [1, { user: { name: 'Me', color: '#000', activeFileId: null } }],
    ]);
    const { provider, emit } = makeProvider(states);
    const cb = vi.fn();
    onAwarenessChange(provider, cb);

    // A guest that joined while the host was already present, then lost the
    // host before any peer-list change event, must still hear about it.
    emit();
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0][0]).toEqual([]);
  });

  it('getConnectedPeers excludes self, marks the host, and falls back for unnamed peers', () => {
    const states = new Map<number, unknown>([
      [1, { user: { name: 'Me', color: '#000' } }],
      [2, { user: { name: 'Host', color: '#818cf8', activeFileId: 'f1', host: true } }],
      [4, { user: {} }],
    ]);
    const { provider } = makeProvider(states);
    expect(getConnectedPeers(provider)).toEqual([
      { id: 2, name: 'Host', color: '#818cf8', activeFileId: 'f1', isHost: true },
      { id: 4, name: 'Anonymous', color: expect.any(String), activeFileId: null, isHost: false },
    ]);
  });
});
