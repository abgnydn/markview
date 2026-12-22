// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';

interface MiniMapProps {
  /** Bumps to trigger a re-sample when the active file's html changes. */
  refreshKey: string | number;
}

/**
 * MiniMap (R2) — silhouette of the whole document at ~1:50, drawn on
 * a narrow canvas in the right rail. The current viewport is a violet
 * box overlaid on the silhouette; clicking anywhere scrolls there.
 * Drag the box to scrub.
 *
 * The silhouette samples DOM rectangles for every block-level element
 * in the content (h1/h2/h3/p/li/blockquote/pre/table) and draws a
 * faint rectangle per element scaled to the canvas. Different element
 * types use slightly different alpha so the page reads like a
 * pictographic table of contents.
 *
 * Cost model: sampling is a layout read per block, so it is cached on an
 * offscreen canvas and only repeated when the document actually changes
 * (refreshKey, resize, or debounced DOM mutations from Mermaid/Shiki
 * rehydration). Scrolling just re-composites the cached silhouette and
 * moves the viewport box.
 *
 * Visibility: the rail is hidden (opacity 0, pointer-events none) until
 * hovered and display:none below 1024px. Sampling and per-frame drawing
 * only run while the rail is actually being shown — otherwise every
 * document open and scroll on every screen size would query the whole
 * document and repaint an invisible canvas.
 */
const KIND_ALPHA: Record<string, number> = {
  H1: 0.85, H2: 0.7, H3: 0.55,
  P:  0.32, LI: 0.32, BLOCKQUOTE: 0.4,
  PRE: 0.5, TABLE: 0.45,
};

const HIDDEN_QUERY = '(max-width: 1024px)';

function hiddenByBreakpoint(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(HIDDEN_QUERY).matches;
}

export function MiniMap({ refreshKey }: MiniMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef({ active: false });
  const [hiddenOnNarrow, setHiddenOnNarrow] = useState(hiddenByBreakpoint);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(HIDDEN_QUERY);
    const onChange = () => setHiddenOnNarrow(mq.matches);
    setHiddenOnNarrow(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (hiddenOnNarrow) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Cached silhouette: redrawn only when the document layout changes.
    const silhouette = document.createElement('canvas');
    const sctx = silhouette.getContext('2d');
    let cssW = 0;
    let cssH = 0;
    let docH = 1;
    let sampled = false;
    let sampleTimer = 0;
    let viewportScheduled = false;
    // True while the rail is being shown (hover on the edge zone or rail).
    let visible = false;
    let hideTimer = 0;

    /** Match the backing store to the CSS box; false while hidden. */
    const fitCanvas = (): boolean => {
      cssW = canvas.clientWidth;
      cssH = canvas.clientHeight;
      if (cssW === 0 || cssH === 0) return false;
      const w = Math.round(cssW * dpr);
      const h = Math.round(cssH * dpr);
      // Assigning width/height clears and reallocates the canvas, so only
      // do it when the size actually changed.
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        silhouette.width = w;
        silhouette.height = h;
        sampled = false;
      }
      return true;
    };

    const drawViewport = () => {
      viewportScheduled = false;
      if (!visible || !sampled || !fitCanvas()) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(silhouette, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const scale = cssH / docH;
      const vpTop = window.scrollY * scale;
      const vpH = Math.max(8, window.innerHeight * scale);
      ctx.fillStyle = 'rgba(185, 164, 255, 0.16)';
      ctx.fillRect(0, vpTop, cssW, vpH);
      ctx.strokeStyle = 'rgba(185, 164, 255, 0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, vpTop + 0.5, cssW - 1, vpH - 1);
    };

    const scheduleViewport = () => {
      if (!visible || viewportScheduled) return;
      viewportScheduled = true;
      requestAnimationFrame(drawViewport);
    };

    const sample = () => {
      sampleTimer = 0;
      if (!visible || !sctx || !fitCanvas()) return;
      const els = document.querySelectorAll<HTMLElement>(
        '.markdown-content h1, .markdown-content h2, .markdown-content h3, ' +
        '.markdown-content p, .markdown-content li, .markdown-content blockquote, ' +
        '.markdown-content pre, .markdown-content table',
      );
      const rows: { y: number; h: number; kind: string }[] = [];
      for (const el of Array.from(els)) {
        const r = el.getBoundingClientRect();
        rows.push({
          y: r.top + window.scrollY,
          h: Math.max(2, r.height),
          kind: el.tagName,
        });
      }
      docH = Math.max(document.documentElement.scrollHeight, 1);
      const scale = cssH / docH;
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sctx.clearRect(0, 0, cssW, cssH);
      for (const row of rows) {
        const y = row.y * scale;
        const h = Math.max(1, row.h * scale);
        sctx.fillStyle = `rgba(232, 230, 225, ${KIND_ALPHA[row.kind] ?? 0.3})`;
        sctx.fillRect(2, y, cssW - 4, h);
      }
      sampled = true;
      scheduleViewport();
    };

    // Debounced: React commits the document in many mutation records, and
    // each sample costs a layout read per block.
    const scheduleSample = (delay = 250) => {
      if (!visible) return;
      if (sampleTimer) window.clearTimeout(sampleTimer);
      sampleTimer = window.setTimeout(sample, delay);
    };
    const onResize = () => scheduleSample(0);

    window.addEventListener('scroll', scheduleViewport, { passive: true });
    window.addEventListener('resize', onResize);

    // Catch deferred DOM mutations from Mermaid + Shiki rehydration.
    const content = document.querySelector('.markdown-content');
    const observer = content
      ? new MutationObserver(() => { if (visible) scheduleSample(); })
      : null;
    if (content && observer) observer.observe(content, { childList: true, subtree: true });

    // The rail (and its edge hover zone) reveal the mini-map on hover.
    const rail = canvas.closest('.viewer-right-rail') as HTMLElement | null;
    const zone = document.querySelector<HTMLElement>('.zen-zone-right');
    const onEnter = () => {
      if (hideTimer) { window.clearTimeout(hideTimer); hideTimer = 0; }
      if (visible) return;
      visible = true;
      if (sampleTimer) { window.clearTimeout(sampleTimer); sampleTimer = 0; }
      if (!sampled) sample();
      else scheduleViewport();
    };
    const onLeave = () => {
      if (hideTimer) window.clearTimeout(hideTimer);
      // The rail fades out over ~280ms; stop right after.
      hideTimer = window.setTimeout(() => { hideTimer = 0; visible = false; }, 400);
    };
    rail?.addEventListener('mouseenter', onEnter);
    rail?.addEventListener('mouseleave', onLeave);
    zone?.addEventListener('mouseenter', onEnter);
    zone?.addEventListener('mouseleave', onLeave);

    // Click + drag = scrub.
    const scrubTo = (clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
      const scrollH = document.documentElement.scrollHeight;
      const target = ratio * scrollH - window.innerHeight * 0.5;
      window.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
    };
    const onMouseDown = (e: MouseEvent) => {
      dragRef.current.active = true;
      scrubTo(e.clientY);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!dragRef.current.active) return;
      scrubTo(e.clientY);
    };
    const onMouseUp = () => { dragRef.current.active = false; };
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      if (sampleTimer) window.clearTimeout(sampleTimer);
      if (hideTimer) window.clearTimeout(hideTimer);
      window.removeEventListener('scroll', scheduleViewport);
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
      rail?.removeEventListener('mouseenter', onEnter);
      rail?.removeEventListener('mouseleave', onLeave);
      zone?.removeEventListener('mouseenter', onEnter);
      zone?.removeEventListener('mouseleave', onLeave);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [refreshKey, hiddenOnNarrow]);

  return (
    <div className="mv-mini-map" aria-hidden="true" title="Document mini-map · click to scrub">
      <canvas ref={canvasRef} className="mv-mini-map-canvas" />
    </div>
  );
}
