// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useKeyboardNav } from '@/hooks/use-keyboard-nav';
import { useCollabStore } from '@/stores/collab-store';
import { useWorkspaceStore } from '@/stores/workspace-store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Harness() {
  useKeyboardNav();
  return null;
}

function press(key: string) {
  window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

describe('useKeyboardNav guest mode', () => {
  let container: HTMLDivElement;
  let root: Root;
  let setActiveFile: ReturnType<typeof vi.fn<(fileId: string) => Promise<void>>>;
  let switchWorkspace: ReturnType<typeof vi.fn<(workspaceId: string) => Promise<void>>>;
  let setSyncedActiveFile: ReturnType<typeof vi.fn<(fileId: string) => void>>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    setActiveFile = vi.fn<(fileId: string) => Promise<void>>(async () => {});
    switchWorkspace = vi.fn<(workspaceId: string) => Promise<void>>(async () => {});
    setSyncedActiveFile = vi.fn<(fileId: string) => void>();
    useWorkspaceStore.setState({
      files: [
        { id: 'l1', filename: 'local-a.md', displayName: 'Local A', order: 0, size: 1 },
        { id: 'l2', filename: 'local-b.md', displayName: 'Local B', order: 1, size: 1 },
      ],
      activeFileId: 'l1',
      workspaces: [
        { id: 'w1', title: 'Local WS', subtitle: '', createdAt: new Date(0), updatedAt: new Date(0), fileCount: 2, totalSize: 2 },
      ],
      setActiveFile,
      switchWorkspace,
    });
    useCollabStore.setState({
      isActive: true,
      isHost: false,
      syncedFiles: [
        { id: 'f1', filename: 'a.md', displayName: 'Alpha', order: 0 },
        { id: 'f2', filename: 'b.md', displayName: 'Beta', order: 1 },
      ],
      syncedActiveFileId: 'f1',
      setSyncedActiveFile,
    });
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = '';
    useCollabStore.setState({ isActive: false, isHost: false, syncedFiles: [], syncedActiveFileId: null });
  });

  it('steps through the shared files for a guest and ignores local workspace digits', async () => {
    await act(async () => { root.render(<Harness />); });

    await act(async () => { press('ArrowDown'); });
    expect(setSyncedActiveFile).toHaveBeenCalledWith('f2');
    expect(setActiveFile).not.toHaveBeenCalled();

    // Digit keys switch LOCAL workspaces; a guest's view is the shared doc.
    await act(async () => { press('1'); });
    expect(switchWorkspace).not.toHaveBeenCalled();
  });

  it('keeps local file arrow navigation and workspace digits for solo users', async () => {
    useCollabStore.setState({ isActive: false, isHost: false });
    await act(async () => { root.render(<Harness />); });

    await act(async () => { press('ArrowDown'); });
    expect(setActiveFile).toHaveBeenCalledWith('l2');
    expect(setSyncedActiveFile).not.toHaveBeenCalled();

    await act(async () => { press('1'); });
    expect(switchWorkspace).toHaveBeenCalledWith('w1');
  });
});
