// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audioWaveforms, marginFootnotes } from '@/lib/markdown/dom-enhancers';

const rect = (top: number) => ({
  top, left: 0, right: 0, bottom: top, width: 0, height: 0, x: 0, y: top,
  toJSON: () => ({}),
}) as DOMRect;

describe('marginFootnotes', () => {
  const originalWidth = window.innerWidth;

  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
  });

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: originalWidth, configurable: true });
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('coalesces scroll bursts into one rAF reposition', () => {
    document.body.innerHTML = `
      <div class="viewer-main">
        <div class="viewer-content">
          <div class="markdown-content">
            <p>Text<a class="footnote-ref" href="#user-content-fn-1">1</a></p>
            <section class="footnotes"><ol><li id="user-content-fn-1">A footnote.</li></ol></section>
          </div>
        </div>
      </div>`;
    const root = document.querySelector<HTMLElement>('.markdown-content')!;
    const link = root.querySelector<HTMLAnchorElement>('a.footnote-ref')!;
    let top = 100;
    link.getBoundingClientRect = () => rect(top);

    const callbacks: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      callbacks.push(cb);
      return callbacks.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const flush = () => callbacks.splice(0).forEach((cb) => cb(0));

    const cleanup = marginFootnotes(root);
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    flush(); // show-class rAF
    const pop = document.querySelector<HTMLElement>('.mv-fn-margin');
    expect(pop).not.toBeNull();
    expect(pop!.style.top).toBe('100px');

    // Five scroll events in one burst schedule exactly one frame and do not
    // write synchronously (the old handler read layout + wrote per event).
    top = 250;
    callbacks.length = 0;
    for (let i = 0; i < 5; i++) window.dispatchEvent(new Event('scroll'));
    expect(callbacks.length).toBe(1);
    expect(pop!.style.top).toBe('100px');
    flush();
    expect(pop!.style.top).toBe('250px');
    cleanup?.();
  });
});

describe('audioWaveforms', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('sizes the canvas once and does not reallocate the backing store on timeupdate', () => {
    document.body.innerHTML = '<div class="markdown-content"><audio controls src="x.opus"></audio></div>';
    const root = document.querySelector<HTMLElement>('.markdown-content')!;

    const ctx = { setTransform: vi.fn(), clearRect: vi.fn(), fillRect: vi.fn(), fillStyle: '' };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(ctx as unknown as CanvasRenderingContext2D);

    const callbacks: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      callbacks.push(cb);
      return callbacks.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const flush = () => callbacks.splice(0).forEach((cb) => cb(0));

    let widthSets = 0;
    const desc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width')!;
    Object.defineProperty(HTMLCanvasElement.prototype, 'width', {
      configurable: true,
      get: desc.get,
      set(this: HTMLCanvasElement, value: number) {
        widthSets++;
        desc.set!.call(this, value);
      },
    });

    try {
      const cleanup = audioWaveforms(root);
      const canvas = root.querySelector<HTMLCanvasElement>('canvas.mv-audio-canvas')!;
      Object.defineProperty(canvas, 'clientWidth', { value: 240, configurable: true });
      Object.defineProperty(canvas, 'clientHeight', { value: 32, configurable: true });

      flush(); // mount rAF draw
      expect(widthSets).toBe(1);
      expect(canvas.width).toBe(240);
      expect(ctx.fillRect).toHaveBeenCalled();

      // timeupdate fires several times a second; no backing-store realloc.
      const audio = root.querySelector('audio')!;
      for (let i = 0; i < 4; i++) audio.dispatchEvent(new Event('timeupdate'));
      expect(widthSets).toBe(1);

      // A real resize still resizes the backing store.
      Object.defineProperty(canvas, 'clientWidth', { value: 300, configurable: true });
      window.dispatchEvent(new Event('resize'));
      expect(widthSets).toBe(2);
      expect(canvas.width).toBe(300);
      cleanup?.();
    } finally {
      Object.defineProperty(HTMLCanvasElement.prototype, 'width', desc);
    }
  });
});
