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
  let setFollowHost: ReturnType<typeof vi.fn<(on: boolean) => void>>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    saveSessionCopy = vi.fn<() => Promise<boolean>>(async () => true);
    reconnectSession = vi.fn<() => Promise<boolean>>(async () => true);
    leaveSession = vi.fn<() => void>();
    setFollowHost = vi.fn<(on: boolean) => void>();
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
      followHost: false,
      saveSessionCopy,
      reconnectSession,
      setFollowHost,
      leaveSession,
    });
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = '';
  });

  it('moves focus into the session card when opened from the pill', async () => {
    await act(async () => { root.render(<ShareStatus />); });
    const pill = container.querySelector<HTMLButtonElement>('.collab-status-pill')!;
    pill.focus();
    expect(document.activeElement).toBe(pill);

    await act(async () => { pill.click(); });
    const card = container.querySelector<HTMLDivElement>('.collab-status-card')!;
    expect(document.activeElement).toBe(card);

    // Escape collapses and returns focus to the pill (existing contract).
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(document.activeElement).toBe(container.querySelector('.collab-status-pill'));
  });

  it('moves focus to the card when auto-open happens while the pill is focused', async () => {
    await act(async () => { root.render(<ShareStatus />); });
    const pill = container.querySelector<HTMLButtonElement>('.collab-status-pill')!;
    pill.focus();
    expect(document.activeElement).toBe(pill);

    await act(async () => { useCollabStore.setState({ hostDisconnected: true }); });
    const card = container.querySelector<HTMLDivElement>('.collab-status-card')!;
    expect(card).not.toBeNull();
    expect(document.activeElement).toBe(card);
  });

  it('does not steal focus when the card auto-opens for a host disconnect', async () => {
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    useCollabStore.setState({ hostDisconnected: true });
    await act(async () => { root.render(<ShareStatus />); });
    expect(container.querySelector('.collab-status-card')).not.toBeNull();
    expect(document.activeElement).toBe(outside);
    outside.remove();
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

  it('gives the people row a grouped participant summary and hides decorative initials', async () => {
    useCollabStore.setState({
      peers: [
        { id: 2, name: 'Host', color: '#818cf8', activeFileId: 'f1', isHost: true },
        { id: 3, name: 'Hana', color: '#34d399', activeFileId: 'f1', isHost: false },
      ],
    });
    await act(async () => { root.render(<ShareStatus />); });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.collab-status-pill')!.click();
    });

    const people = container.querySelector<HTMLElement>('.collab-status-people')!;
    expect(people.getAttribute('role')).toBe('group');
    expect(people.getAttribute('aria-label')).toBe('3 people in session: Guest (you), Host, Hana');
    const avatars = people.querySelectorAll('.collab-status-avatar');
    expect(avatars).toHaveLength(3);
    avatars.forEach((avatar) => expect(avatar.getAttribute('aria-hidden')).toBe('true'));
    expect(people.querySelector('.collab-status-people-label')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows a retryable error and toast when saving a copy fails, then allows retry', async () => {
    saveSessionCopy.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const toasts: string[] = [];
    const onToast = (e: Event) => {
      const message = (e as CustomEvent<{ message?: string }>).detail?.message;
      if (message) toasts.push(message);
    };
    window.addEventListener('markview:toast', onToast);
    try {
      await act(async () => { root.render(<ShareStatus />); });
      await act(async () => {
        container.querySelector<HTMLButtonElement>('.collab-status-pill')!.click();
      });
      await act(async () => {
        container.querySelector<HTMLButtonElement>('.collab-status-save')!.click();
      });

      let save = container.querySelector<HTMLButtonElement>('.collab-status-save')!;
      expect(save.disabled).toBe(false);
      expect(save.textContent).toContain('Retry save');
      expect(save.getAttribute('title')).toContain('Couldn’t save');
      expect(toasts.filter((t) => t.includes('Couldn’t save'))).toHaveLength(1);

      await act(async () => { save.click(); });
      save = container.querySelector<HTMLButtonElement>('.collab-status-save')!;
      expect(save.textContent).toContain('Saved');
      expect(saveSessionCopy).toHaveBeenCalledTimes(2);
      expect(toasts.filter((t) => t.includes('Couldn’t save'))).toHaveLength(1);
    } finally {
      window.removeEventListener('markview:toast', onToast);
    }
  });

  it('surfaces a retryable error when saving a copy rejects', async () => {
    saveSessionCopy.mockRejectedValueOnce(new Error('quota'));
    await act(async () => { root.render(<ShareStatus />); });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.collab-status-pill')!.click();
    });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.collab-status-save')!.click();
    });

    const save = container.querySelector<HTMLButtonElement>('.collab-status-save')!;
    expect(save.textContent).toContain('Retry save');
    expect(save.disabled).toBe(false);
  });

  it('does not offer "Save a copy" to the host', async () => {
    useCollabStore.setState({ isHost: true });
    await act(async () => { root.render(<ShareStatus />); });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.collab-status-pill')!.click();
    });

    expect(container.querySelector('.collab-status-save')).toBeNull();
    expect(container.querySelector('.collab-status-reconnect')).toBeNull();
    expect(container.querySelector('.collab-status-follow')).toBeNull();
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

  it('collapses on Escape and returns focus to the pill', async () => {
    await act(async () => { root.render(<ShareStatus />); });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.collab-status-pill')!.click();
    });
    expect(container.querySelector('.collab-status-card')).not.toBeNull();

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(container.querySelector('.collab-status-card')).toBeNull();
    const pill = container.querySelector<HTMLButtonElement>('.collab-status-pill');
    expect(pill).not.toBeNull();
    expect(document.activeElement).toBe(pill);
  });

  it('keeps the card open when Escape only cancels the name edit', async () => {
    await act(async () => { root.render(<ShareStatus />); });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.collab-status-pill')!.click();
    });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.collab-status-name-display')!.click();
    });
    const input = container.querySelector<HTMLInputElement>('.collab-status-name-input');
    expect(input).not.toBeNull();

    await act(async () => {
      input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('.collab-status-name-input')).toBeNull();
    expect(container.querySelector('.collab-status-card')).not.toBeNull();
  });

  it('returns focus to the name button after committing or cancelling inline rename', async () => {
    await act(async () => { root.render(<ShareStatus />); });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.collab-status-pill')!.click();
    });

    const openEdit = async () => {
      const display = container.querySelector<HTMLButtonElement>('.collab-status-name-display')!;
      await act(async () => { display.click(); });
      const input = container.querySelector<HTMLInputElement>('.collab-status-name-input')!;
      input.focus();
      return input;
    };

    const input = await openEdit();
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(container.querySelector('.collab-status-name-input')).toBeNull();
    expect(document.activeElement).toBe(container.querySelector('.collab-status-name-display'));

    const input2 = await openEdit();
    await act(async () => {
      input2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('.collab-status-name-input')).toBeNull();
    expect(document.activeElement).toBe(container.querySelector('.collab-status-name-display'));
  });

  it('exposes accessible names on the session controls', async () => {
    await act(async () => { root.render(<ShareStatus />); });
    const pill = container.querySelector<HTMLButtonElement>('.collab-status-pill')!;
    expect(pill.getAttribute('aria-label')).toContain('1 person in session');

    await act(async () => { pill.click(); });
    const card = container.querySelector('.collab-status-card')!;
    expect(card.getAttribute('role')).toBe('group');
    expect(card.getAttribute('aria-label')).toBe('Collaboration session');
    expect(container.querySelector('.collab-status-collapse')?.getAttribute('aria-label')).toContain('Collapse');
    expect(container.querySelector('.collab-status-copy')?.getAttribute('aria-label')).toBe('Copy share link');
    expect(container.querySelector('.collab-status-name-display')?.getAttribute('aria-label')).toContain('Guest');
    // The whisper toast is the single live-region announcement; the notice
    // is the visual repeat of it.
    expect(container.querySelector('.collab-status-notice')).toBeNull();
  });

  it('does not double-announce the disconnect notice as a live region', async () => {
    useCollabStore.setState({ hostDisconnected: true });
    await act(async () => { root.render(<ShareStatus />); });
    const notice = container.querySelector('.collab-status-notice');
    expect(notice).not.toBeNull();
    expect(notice?.getAttribute('role')).toBeNull();
  });

  it('offers a guest a Follow host toggle reflecting the store state', async () => {
    await act(async () => { root.render(<ShareStatus />); });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.collab-status-pill')!.click();
    });
    const follow = container.querySelector<HTMLButtonElement>('.collab-status-follow')!;
    expect(follow.getAttribute('aria-pressed')).toBe('false');
    expect(follow.textContent).toContain('Follow host');

    await act(async () => { follow.click(); });
    expect(setFollowHost).toHaveBeenCalledWith(true);

    await act(async () => { useCollabStore.setState({ followHost: true }); });
    expect(follow.getAttribute('aria-pressed')).toBe('true');
    expect(follow.textContent).toContain('Following host');
  });

  it('shows a follow-host cue on the collapsed pill only for a following guest', async () => {
    useCollabStore.setState({ followHost: true });
    await act(async () => { root.render(<ShareStatus />); });
    let pill = container.querySelector<HTMLButtonElement>('.collab-status-pill')!;
    expect(pill.querySelector('.collab-status-following')).not.toBeNull();
    expect(pill.getAttribute('aria-label')).toContain('following the host’s file');
    expect(pill.getAttribute('title')).toContain('following the host’s file');

    // Follow off → no cue.
    await act(async () => { useCollabStore.setState({ followHost: false }); });
    pill = container.querySelector<HTMLButtonElement>('.collab-status-pill')!;
    expect(pill.querySelector('.collab-status-following')).toBeNull();
    expect(pill.getAttribute('aria-label')).not.toContain('following');

    // Hosts never follow the host (even if a stale flag were true).
    useCollabStore.setState({ isHost: true, followHost: true });
    await act(async () => { root.render(<ShareStatus />); });
    pill = container.querySelector<HTMLButtonElement>('.collab-status-pill')!;
    expect(pill.querySelector('.collab-status-following')).toBeNull();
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
