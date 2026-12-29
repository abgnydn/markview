// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PresenceAvatars } from '@/components/collab/presence-avatars';
import { useCollabStore } from '@/stores/collab-store';
import { useWorkspaceStore } from '@/stores/workspace-store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const peer = {
  id: 2,
  name: 'Host',
  color: '#818cf8',
  activeFileId: 'f1',
  isHost: true,
};
const sharedFile = { id: 'f1', filename: 'a.md', displayName: 'A', order: 0 };
const localFile = { id: 'f1', filename: 'a.md', displayName: 'A', order: 0, size: 1 };

describe('PresenceAvatars file following', () => {
  let container: HTMLDivElement;
  let root: Root;
  let setSyncedActiveFile: ReturnType<typeof vi.fn<(fileId: string) => void>>;
  let setActiveFile: ReturnType<typeof vi.fn<(fileId: string) => Promise<void>>>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    setSyncedActiveFile = vi.fn<(fileId: string) => void>();
    setActiveFile = vi.fn<(fileId: string) => Promise<void>>(async () => {});
    useCollabStore.setState({
      isActive: true,
      isHost: false,
      peers: [peer],
      syncedFiles: [sharedFile],
      setSyncedActiveFile,
    });
    useWorkspaceStore.setState({
      files: [localFile],
      setActiveFile,
    });
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = '';
  });

  it('does not follow a guest peer to a file missing from shared files', async () => {
    useCollabStore.setState({
      peers: [{ ...peer, activeFileId: 'missing' }],
    });
    await act(async () => { root.render(<PresenceAvatars />); });
    const button = container.querySelector<HTMLButtonElement>('.mv-presence-avatar')!;
    expect(button.getAttribute('title')).not.toContain('click to follow');
    await act(async () => { button.click(); });
    expect(setSyncedActiveFile).not.toHaveBeenCalled();
  });

  it('follows a guest peer to a valid shared file', async () => {
    await act(async () => { root.render(<PresenceAvatars />); });
    const button = container.querySelector<HTMLButtonElement>('.mv-presence-avatar')!;
    expect(button.getAttribute('title')).toContain('click to follow');
    await act(async () => { button.click(); });
    expect(setSyncedActiveFile).toHaveBeenCalledWith('f1');
  });

  it('does not let the host open a peer file from another workspace', async () => {
    useCollabStore.setState({
      isHost: true,
      peers: [{ ...peer, activeFileId: 'foreign' }],
    });
    await act(async () => { root.render(<PresenceAvatars />); });
    const button = container.querySelector<HTMLButtonElement>('.mv-presence-avatar')!;
    expect(button.getAttribute('title')).not.toContain('click to follow');
    await act(async () => { button.click(); });
    expect(setActiveFile).not.toHaveBeenCalled();
  });

  it('lets the host follow a peer to a file in the active workspace', async () => {
    useCollabStore.setState({ isHost: true });
    await act(async () => { root.render(<PresenceAvatars />); });
    const button = container.querySelector<HTMLButtonElement>('.mv-presence-avatar')!;
    await act(async () => { button.click(); });
    expect(setActiveFile).toHaveBeenCalledWith('f1');
  });

  it('exposes each peer name and the follow action as the accessible label', async () => {
    useCollabStore.setState({
      peers: [
        { ...peer, id: 2, name: 'Hana' },
        { ...peer, id: 3, name: 'Hugo' },
      ],
    });
    await act(async () => { root.render(<PresenceAvatars />); });
    const buttons = container.querySelectorAll<HTMLButtonElement>('.mv-presence-avatar');
    expect(buttons[0].getAttribute('aria-label')).toBe('Hana — follow to their current file');
    expect(buttons[1].getAttribute('aria-label')).toBe('Hugo — follow to their current file');
  });

  it('omits the follow action from the label when the peer file is not visible', async () => {
    useCollabStore.setState({
      peers: [{ ...peer, name: 'Hana', activeFileId: 'missing' }],
    });
    await act(async () => { root.render(<PresenceAvatars />); });
    const button = container.querySelector<HTMLButtonElement>('.mv-presence-avatar')!;
    expect(button.getAttribute('aria-label')).toBe('Hana');
  });
});
