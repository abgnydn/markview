// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShareStatus } from '@/components/collab/share-status';
import { useCollabStore } from '@/stores/collab-store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('ShareStatus guest actions', () => {
  let container: HTMLDivElement;
  let root: Root;
  let saveSessionCopy: ReturnType<typeof vi.fn<() => Promise<boolean>>>;
  let reconnectSession: ReturnType<typeof vi.fn<() => Promise<boolean>>>;
  let leaveSession: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    saveSessionCopy = vi.fn<() => Promise<boolean>>(async () => true);
    reconnectSession = vi.fn<() => Promise<boolean>>(async () => true);
    leaveSession = vi.fn<() => void>();
    useCollabStore.setState({
      isActive: true,
      isHost: false,
      hostDisconnected: false,
      roomId: 'mkv-aabbccddeeff',
      peers: [],
      shareUrl: 'https://markview.ai/?room=mkv-aabbccddeeff#k=SECRET',
      localUserName: 'Guest',
      syncedTitle: 'Team Handbook',
      syncedFiles: [{ id: 'f1', filename: 'intro.md', displayName: 'Intro', order: 0 }],
      syncedActiveFileId: 'f1',
      syncedActiveFileContent: 'hello',
      saveSessionCopy,
      reconnectSession,
      leaveSession,
    });
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = '';
  });

  it('offers a guest "Save a copy" next to "Leave session" and saves on click', async () => {
    await act(async () => { root.render(<ShareStatus />); });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.collab-status-pill')!.click();
    });

    const save = container.querySelector<HTMLButtonElement>('.collab-status-save');
    expect(save).not.toBeNull();
    expect(save!.textContent).toContain('Save a copy');
    expect(container.querySelector('.collab-status-stop')!.textContent).toContain('Leave session');
    // Reconnect is only offered once the host is actually gone.
    expect(container.querySelector('.collab-status-reconnect')).toBeNull();

    await act(async () => { save!.click(); });
    expect(saveSessionCopy).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.collab-status-save')!.textContent).toContain('Saved');
  });

  it('does not offer "Save a copy" to the host', async () => {
    useCollabStore.setState({ isHost: true });
    await act(async () => { root.render(<ShareStatus />); });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.collab-status-pill')!.click();
    });

    expect(container.querySelector('.collab-status-save')).toBeNull();
    expect(container.querySelector('.collab-status-reconnect')).toBeNull();
    expect(container.querySelector('.collab-status-stop')!.textContent).toContain('Stop sharing');
  });

  it('auto-expands with a notice when the host disconnects', async () => {
    useCollabStore.setState({ hostDisconnected: true });
    await act(async () => { root.render(<ShareStatus />); });

    // No pill click: the card opens itself and points at Save a copy.
    expect(container.querySelector('.collab-status-pill')).toBeNull();
    expect(container.querySelector('.collab-status-card')).not.toBeNull();
    expect(container.querySelector('.collab-status-notice')?.textContent).toContain('Host disconnected');
    expect(container.querySelector('.collab-status-save')?.textContent).toContain('Save a copy');
    expect(container.querySelector('.collab-status-reconnect')?.textContent).toContain('Reconnect');
  });

  it('shows progress while reconnecting and returns to idle after a failed retry', async () => {
    let resolveReconnect: (value: boolean) => void = () => {};
    const reconnect = vi.fn<() => Promise<boolean>>(
      () => new Promise((resolve) => { resolveReconnect = resolve; }),
    );
    useCollabStore.setState({ hostDisconnected: true, reconnectSession: reconnect });
    await act(async () => { root.render(<ShareStatus />); });

    const btn = container.querySelector<HTMLButtonElement>('.collab-status-reconnect');
    expect(btn).not.toBeNull();

    await act(async () => { btn!.click(); });
    expect(reconnect).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.collab-status-reconnect')!.textContent).toContain('Reconnecting…');

    await act(async () => { resolveReconnect(false); });
    const after = container.querySelector('.collab-status-reconnect')!.textContent ?? '';
    expect(after).not.toContain('Reconnecting');
    expect(after).toContain('Reconnect');
  });
});
