// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Toolbar } from '@/components/viewer/toolbar';
import { useCollabStore } from '@/stores/collab-store';
import { useWorkspaceStore } from '@/stores/workspace-store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Toolbar in a guest session', () => {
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
      isActive: true,
      isHost: false,
      syncedTitle: 'Team Handbook',
      syncedFiles: [{ id: 'f1', filename: 'intro.md', displayName: 'Intro', order: 0 }],
      syncedActiveFileId: 'f1',
    });
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = '';
  });

  it('shows the shared title and a guest-safe overflow menu with Edit file', async () => {
    const onToggleEditor = vi.fn();
    const onTogglePresentation = vi.fn();
    await act(async () => {
      root.render(
        <Toolbar
          onToggleEditor={onToggleEditor}
          onTogglePresentation={onTogglePresentation}
          onGoHome={() => {}}
        />,
      );
    });

    // The shared workspace title stands in for the (missing) local one.
    expect(container.querySelector('.toolbar-workspace-name')?.textContent).toBe('Team Handbook');

    const more = container.querySelector<HTMLButtonElement>('button[title="More actions"]');
    expect(more).not.toBeNull();
    await act(async () => { more!.click(); });

    const labels = Array.from(container.querySelectorAll('.toolbar-overflow-item'))
      .map((n) => n.textContent?.trim() ?? '');
    expect(labels).toContain('Edit file');
    // Local-workspace-only actions are hidden for guests.
    expect(labels).not.toContain('New file');
    expect(labels).not.toContain('Upload .md…');
    expect(labels).not.toContain('Split view');
    expect(labels).not.toContain('Compare diff');
    expect(labels).not.toContain('Browse files');
    expect(labels).not.toContain('Clear all');

    const edit = Array.from(container.querySelectorAll<HTMLButtonElement>('.toolbar-overflow-item'))
      .find((n) => n.textContent?.includes('Edit file'));
    await act(async () => { edit!.click(); });
    expect(onToggleEditor).toHaveBeenCalledTimes(1);
  });
});
