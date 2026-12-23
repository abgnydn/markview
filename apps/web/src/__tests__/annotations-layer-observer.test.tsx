// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnnotationsLayer } from '@/components/viewer/annotations-layer';
import { useAnnotationStore } from '@/stores/annotation-store';
import type { Annotation } from '@/lib/annotations';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sample: Annotation = {
  id: 'a1',
  fileId: 'f1',
  anchorText: 'quick brown fox',
  contextBefore: 'The ',
  contextAfter: ' jumps',
  note: 'note',
  color: 'yellow',
  createdAt: 1,
};

describe('AnnotationsLayer observer gating', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    document.body.innerHTML = `
      <div class="viewer-main">
        <div class="markdown-content"><p>The quick brown fox jumps over the lazy dog.</p></div>
      </div>`;
    useAnnotationStore.setState({ fileId: null, annotations: [], activeAnnotationId: null });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('skips the MutationObserver with no annotations, then observes when one exists', async () => {
    // Don't run the rAF position pass; jsdom has no layout.
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');

    await act(async () => {
      root.render(<AnnotationsLayer fileId="f1" refreshKey="f1" />);
    });
    expect(observe).not.toHaveBeenCalled();

    await act(async () => {
      useAnnotationStore.setState({ annotations: [sample] });
    });
    expect(observe).toHaveBeenCalledTimes(1);
    expect(observe.mock.calls[0][0]).toBe(document.querySelector('.markdown-content'));
  });
});
