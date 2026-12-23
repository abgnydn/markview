// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Sidebar } from '@/components/viewer/sidebar';
import { useCollabStore } from '@/stores/collab-store';
import { useWorkspaceStore } from '@/stores/workspace-store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Sidebar guest mode', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    useWorkspaceStore.setState({
      workspaces: [],
      activeWorkspaceId: null,
      files: [],
      activeFileId: null,
      activeFileContent: null,
      isContentLoading: false,
      isLoaded: true,
    });
    useCollabStore.setState({
      isActive: false,
      isHost: false,
      syncedTitle: null,
      syncedFiles: [],
      syncedActiveFileId: null,
    });
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = '';
  });

  it('renders the shared workspace for a guest with no local workspace', async () => {
    // The normal guest case: a fresh browser with no local workspaces
    // opening a share link. The sidebar used to return null here (it keyed
    // off the local activeWorkspace), leaving the guest with no file list.
    useCollabStore.setState({
      isActive: true,
      isHost: false,
      syncedTitle: 'Team Handbook',
      syncedFiles: [
        { id: 'f1', filename: 'intro.md', displayName: 'Intro', order: 0 },
        { id: 'f2', filename: 'notes.md', displayName: 'Notes', order: 1 },
      ],
      syncedActiveFileId: 'f1',
    });

    await act(async () => { root.render(<Sidebar />); });

    expect(container.querySelector('.sidebar')).not.toBeNull();
    expect(container.querySelector('.sidebar-title')?.textContent).toBe('Team Handbook');
    const names = Array.from(container.querySelectorAll('.sidebar-item-name')).map((n) => n.textContent);
    expect(names).toEqual(['Intro', 'Notes']);
    // Guests can't start a local share from the sidebar — the floating
    // ShareStatus pill manages the session they joined.
    expect(container.querySelector('.collab-share-btn')).toBeNull();
  });

  it('still renders nothing without a workspace when not in a session', async () => {
    await act(async () => { root.render(<Sidebar />); });
    expect(container.querySelector('.sidebar')).toBeNull();
  });
});
