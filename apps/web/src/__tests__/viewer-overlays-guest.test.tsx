// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useViewerOverlays } from '@/hooks/use-viewer-overlays';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Overlays = ReturnType<typeof useViewerOverlays>;

function Harness({ enabled, bind }: { enabled?: boolean; bind: (s: Overlays) => void }) {
  const state = useViewerOverlays(enabled);
  bind(state);
  return null;
}

function pressCtrlJ() {
  window.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'j', ctrlKey: true, bubbles: true, cancelable: true }),
  );
}

describe('useViewerOverlays guest gating', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = '';
  });

  it('keeps local-only overlays closed for guests', async () => {
    let state: Overlays | null = null;
    const bind = (s: Overlays) => { state = s; };
    await act(async () => { root.render(<Harness enabled={false} bind={bind} />); });

    await act(async () => { pressCtrlJ(); });
    expect(state!.aiChatOpen).toBe(false);

    await act(async () => {
      window.dispatchEvent(new CustomEvent('markview:open-file-browser'));
    });
    expect(state!.fileBrowserOpen).toBe(false);
  });

  it('still opens both overlays for local users', async () => {
    let state: Overlays | null = null;
    const bind = (s: Overlays) => { state = s; };
    await act(async () => { root.render(<Harness enabled bind={bind} />); });

    await act(async () => { pressCtrlJ(); });
    expect(state!.aiChatOpen).toBe(true);

    await act(async () => {
      window.dispatchEvent(new CustomEvent('markview:open-file-browser'));
    });
    expect(state!.fileBrowserOpen).toBe(true);
  });
});
