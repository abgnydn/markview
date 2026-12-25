// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchDialog } from '@/components/viewer/search-dialog';
import { useCollabStore } from '@/stores/collab-store';
import { useWorkspaceStore } from '@/stores/workspace-store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

type CollabState = ReturnType<typeof useCollabStore.getState>;

describe('SearchDialog guest mode', () => {
  let container: HTMLDivElement;
  let root: Root;
  let setSyncedActiveFile: ReturnType<typeof vi.fn<(fileId: string) => void>>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    setSyncedActiveFile = vi.fn<(fileId: string) => void>();
    useWorkspaceStore.setState({ activeWorkspaceId: null, files: [], activeFileId: null });
    const getYText = vi.fn((id: string) => ({
      toString: () => (id === 'f1' ? 'alpha doc with needle inside' : 'beta doc no match'),
    }));
    useCollabStore.setState({
      isActive: true,
      isHost: false,
      hostDisconnected: false,
      syncedFiles: [
        { id: 'f1', filename: 'a.md', displayName: 'Alpha', order: 0 },
        { id: 'f2', filename: 'b.md', displayName: 'Beta', order: 1 },
      ],
      syncedActiveFileId: 'f1',
      setSyncedActiveFile,
      getYText: getYText as unknown as CollabState['getYText'],
    });
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = '';
  });

  it('searches the shared files for a guest and navigates to the hit', async () => {
    await act(async () => { root.render(<SearchDialog />); });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    const dialog = container.querySelector<HTMLDivElement>('.search-dialog')!;
    expect(dialog).not.toBeNull();
    // Local-AI "meaning" mode only exists for local workspaces.
    expect(dialog.querySelector('.search-mode-toggle')).toBeNull();
    const input = dialog.querySelector<HTMLInputElement>('.search-input')!;
    expect(input.getAttribute('placeholder')).toBe('Search shared files…');

    await act(async () => { setInputValue(input, 'needle'); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)); });

    const results = dialog.querySelectorAll<HTMLButtonElement>('.search-result-item');
    expect(results.length).toBe(1);
    expect(results[0]!.textContent).toContain('Alpha');
    expect(results[0]!.textContent).toContain('needle');

    await act(async () => { results[0]!.click(); });
    expect(setSyncedActiveFile).toHaveBeenCalledWith('f1');
    expect(container.querySelector('.search-dialog')).toBeNull();
  });

  it('reports no matches from the shared files without mentioning meaning search', async () => {
    await act(async () => { root.render(<SearchDialog />); });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    const input = container.querySelector<HTMLInputElement>('.search-input')!;
    await act(async () => { setInputValue(input, 'zzz-nothing'); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)); });

    const empty = container.querySelector('.search-empty');
    expect(empty?.textContent).toContain('in the shared files');
    expect(empty?.textContent).not.toContain('meaning');
  });
});
