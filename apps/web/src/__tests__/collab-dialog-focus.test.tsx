// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JoinDialog } from '@/components/collab/join-dialog';
import { ShareDialog } from '@/components/collab/share-dialog';
import { useCollabStore } from '@/stores/collab-store';
import { useWorkspaceStore } from '@/stores/workspace-store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function pressTab(opts: { shiftKey?: boolean } = {}) {
  window.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true, ...opts }),
  );
}

describe('collab dialog focus containment', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    useCollabStore.setState({
      isActive: false,
      isHost: false,
      isConnecting: false,
      hostDisconnected: false,
      shareUrl: null,
      peers: [],
      joinRoom: vi.fn(async () => {}),
      shareWorkspace: vi.fn(async () => 'https://markview.ai/?room=mkv-test#k=SECRET'),
      leaveSession: vi.fn(),
    });
    useWorkspaceStore.setState({ activeWorkspaceId: 'ws-1' });
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = '';
  });

  it('keeps focus on the autoFocus input and cycles Tab inside JoinDialog', async () => {
    await act(async () => { root.render(<JoinDialog roomId="mkv-test" onClose={vi.fn()} />); });

    const dialog = container.querySelector<HTMLDivElement>('.collab-dialog')!;
    const close = container.querySelector<HTMLButtonElement>('.collab-dialog-close')!;
    const input = container.querySelector<HTMLInputElement>('.collab-input')!;
    const join = container.querySelector<HTMLButtonElement>('.collab-btn-primary')!;

    // The input's autoFocus already owns focus; the trap leaves it there.
    expect(document.activeElement).toBe(input);

    // Tab from the last control wraps to the first.
    join.focus();
    await act(async () => { pressTab(); });
    expect(document.activeElement).toBe(close);

    // Shift+Tab from the first control wraps to the last.
    close.focus();
    await act(async () => { pressTab({ shiftKey: true }); });
    expect(document.activeElement).toBe(join);

    // Container focused (fallback) → Shift+Tab jumps to the last control.
    dialog.focus();
    await act(async () => { pressTab({ shiftKey: true }); });
    expect(document.activeElement).toBe(join);
  });

  it('submits only once on repeated Enter while a join is pending', async () => {
    let resolveJoin: () => void = () => {};
    const joinRoom = vi.fn(
      () => new Promise<void>((resolve) => { resolveJoin = resolve; }),
    );
    useCollabStore.setState({ joinRoom });
    await act(async () => { root.render(<JoinDialog roomId="mkv-test" onClose={vi.fn()} />); });

    const input = container.querySelector<HTMLInputElement>('.collab-input')!;
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(joinRoom).toHaveBeenCalledTimes(1);

    await act(async () => { resolveJoin(); });
  });

  it('moves focus into ShareDialog when nothing inside it is focused', async () => {
    await act(async () => { root.render(<ShareDialog onClose={vi.fn()} />); });

    const close = container.querySelector<HTMLButtonElement>('.collab-dialog-close')!;
    const start = container.querySelector<HTMLButtonElement>('.collab-btn-primary')!;
    expect(document.activeElement).toBe(close);

    start.focus();
    await act(async () => { pressTab(); });
    expect(document.activeElement).toBe(close);

    close.focus();
    await act(async () => { pressTab({ shiftKey: true }); });
    expect(document.activeElement).toBe(start);
  });

  it('pulls focus back into the dialog when it has fallen to <body>', async () => {
    await act(async () => { root.render(<ShareDialog onClose={vi.fn()} />); });
    const close = container.querySelector<HTMLButtonElement>('.collab-dialog-close')!;

    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);

    await act(async () => { pressTab(); });
    expect(document.activeElement).toBe(close);
  });

  it('moves focus to the Copy link action once sharing starts', async () => {
    const shareWorkspace = vi.fn(async () => {
      useCollabStore.setState({
        isActive: true,
        shareUrl: 'https://markview.ai/?room=mkv-test#k=SECRET',
      });
      return 'https://markview.ai/?room=mkv-test#k=SECRET';
    });
    useCollabStore.setState({ shareWorkspace });

    await act(async () => { root.render(<ShareDialog onClose={vi.fn()} />); });
    const start = container.querySelector<HTMLButtonElement>('.collab-btn-primary')!;
    start.focus();
    await act(async () => { start.click(); });

    const copy = container.querySelector<HTMLButtonElement>('.collab-btn-icon');
    expect(copy).not.toBeNull();
    expect(document.activeElement).toBe(copy);
  });
});
