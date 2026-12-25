// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandPalette } from '@/components/viewer/command-palette';
import { useCollabStore } from '@/stores/collab-store';
import { useWorkspaceStore } from '@/stores/workspace-store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('CommandPalette guest mode', () => {
  let container: HTMLDivElement;
  let root: Root;
  let setSyncedActiveFile: ReturnType<typeof vi.fn<(fileId: string) => void>>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    setSyncedActiveFile = vi.fn<(fileId: string) => void>();
    useWorkspaceStore.setState({
      activeWorkspaceId: null,
      activeFileId: null,
      files: [],
      workspaces: [],
    });
    useCollabStore.setState({
      isActive: true,
      isHost: false,
      syncedActiveFileId: 'f2',
      syncedFiles: [
        { id: 'f1', filename: 'a.md', displayName: 'Alpha', order: 0 },
        { id: 'f2', filename: 'b.md', displayName: 'Beta', order: 1 },
      ],
      setSyncedActiveFile,
    });
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = '';
  });

  it('lists shared files for a guest and jumps through the shared doc', async () => {
    await act(async () => { root.render(<CommandPalette />); });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    const itemEls = [...container.querySelectorAll<HTMLElement>('.mv-palette-item')];
    const texts = itemEls.map((n) => n.textContent ?? '');

    expect(texts.some((t) => t.includes('Go to · Alpha'))).toBe(true);
    expect(texts.find((t) => t.includes('Go to · Beta'))).toContain('✓ open');
    // Local workspace commands don't apply to a guest's shared view.
    expect(texts.some((t) => t.includes('Workspace ·'))).toBe(false);
    // File browser and AI chat browse local workspaces — not offered to guests.
    expect(texts.some((t) => t.includes('Browse all workspaces'))).toBe(false);
    expect(texts.some((t) => t.includes('Open AI chat'))).toBe(false);

    const alpha = itemEls.find((n) => n.textContent?.includes('Go to · Alpha'))!;
    await act(async () => { alpha.click(); });
    expect(setSyncedActiveFile).toHaveBeenCalledWith('f1');
    expect(container.querySelector('.mv-palette')).toBeNull();
  });
});
