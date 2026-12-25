// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WorkspaceTabs } from '@/components/workspace/workspace-tabs';
import { useCollabStore } from '@/stores/collab-store';
import { useWorkspaceStore } from '@/stores/workspace-store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('WorkspaceTabs guest gating', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    useWorkspaceStore.setState({
      workspaces: [
        { id: 'w1', title: 'Alpha', subtitle: '', createdAt: new Date(0), updatedAt: new Date(0), fileCount: 1, totalSize: 10 },
        { id: 'w2', title: 'Beta', subtitle: '', createdAt: new Date(0), updatedAt: new Date(0), fileCount: 1, totalSize: 10 },
      ],
      activeWorkspaceId: 'w1',
    });
    useCollabStore.setState({ isActive: false, isHost: false });
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = '';
    useCollabStore.setState({ isActive: false, isHost: false });
  });

  it('hides the local workspace tabs for a collab guest', async () => {
    useCollabStore.setState({ isActive: true, isHost: false });
    await act(async () => { root.render(<WorkspaceTabs />); });
    expect(container.querySelector('.workspace-tabs')).toBeNull();
  });

  it('keeps the workspace tabs for local users and hosts', async () => {
    await act(async () => { root.render(<WorkspaceTabs />); });
    expect(container.querySelectorAll('.workspace-tab')).toHaveLength(2);

    useCollabStore.setState({ isActive: true, isHost: true });
    await act(async () => { root.render(<WorkspaceTabs />); });
    expect(container.querySelectorAll('.workspace-tab')).toHaveLength(2);
  });
});
