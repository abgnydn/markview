// SPDX-License-Identifier: Apache-2.0

import { useEffect } from 'react';
import { useThemeStore } from '@/stores/theme-store';

/**
 * usePolishEffects — mount-once ambient hooks for the polish layer.
 * Each effect is independent and toggles a body class or positions a
 * decorative layer that the styles in zen.css respond to. Centralized here
 * so viewer-page stays clean and we can adjust thresholds in one place.
 *
 *   N2  Hold-⌘ 600ms        → body.mv-keyhint-show
 *   N5  Fast scroll (>1.5px/ms) → body.mv-fast-scroll (cleared on settle)
 *   N17 Mouse over .viewer-main → moves the .mv-cursor-glow layer
 *   N20 30s idle             → body.mv-idle (cleared on any input)
 */
export function usePolishEffects(): void {
  const atmosphere = useThemeStore((s) => s.atmosphere);

  // N2 — hold ⌘ (or Ctrl) for 600ms to reveal keyhints. Release to hide.
  useEffect(() => {
    let timer: number | null = null;
    const isMeta = (e: KeyboardEvent) =>
      e.key === 'Meta' || e.key === 'Control';
    const onDown = (e: KeyboardEvent) => {
      if (!isMeta(e)) return;
      if (timer !== null) return;
      timer = window.setTimeout(() => {
        document.body.classList.add('mv-keyhint-show');
        timer = null;
      }, 600);
    };
    const onUp = (e: KeyboardEvent) => {
      if (!isMeta(e)) return;
      if (timer !== null) { window.clearTimeout(timer); timer = null; }
      document.body.classList.remove('mv-keyhint-show');
    };
    const onBlur = () => {
      if (timer !== null) { window.clearTimeout(timer); timer = null; }
      document.body.classList.remove('mv-keyhint-show');
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);

  // N5 — velocity-aware atmosphere dim. Tracks scroll dy/dt; if it
  // exceeds ~1.5 px/ms (fast flick) we dim, clearing on settle.
  //
  // Only runs while an atmosphere is active: with the default `none`
  // there is no `.atmosphere` element to dim, and mutating a class on
  // <body> on every scroll event was invalidating style for the whole
  // document (measured ~2ms per scroll event in the handler).
  useEffect(() => {
    if (atmosphere === 'none') return;
    let lastY = window.scrollY;
    let lastT = performance.now();
    let clearTimer: number | null = null;
    let dimmed = false;
    const onScroll = () => {
      const y = window.scrollY;
      const now = performance.now();
      const dy = Math.abs(y - lastY);
      const dt = Math.max(1, now - lastT);
      lastY = y;
      lastT = now;
      if (dy / dt > 1.5) {
        if (!dimmed) {
          dimmed = true;
          document.body.classList.add('mv-fast-scroll');
        }
        if (clearTimer !== null) window.clearTimeout(clearTimer);
        clearTimer = window.setTimeout(() => {
          clearTimer = null;
          dimmed = false;
          document.body.classList.remove('mv-fast-scroll');
        }, 280);
      }
    };
    // The window owns the scroll (zen.css: .viewer-main is overflow:
    // visible), so only a window listener can ever fire here.
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (clearTimer !== null) window.clearTimeout(clearTimer);
      document.body.classList.remove('mv-fast-scroll');
    };
  }, [atmosphere]);

  // N17 — soft highlighter cursor in viewer: a dedicated element moved with
  // `transform` straight from JS. rAF-throttled to one update per frame.
  //
  // Previously this wrote --cursor-x / --cursor-y on .viewer-main, which
  // are inherited custom properties: every mouse frame dirtied style for the
  // whole document subtree (~28ms per update on a 2,700-node note vs ~0.3ms
  // for writing transform on the element itself).
  useEffect(() => {
    const main = document.querySelector<HTMLElement>('.viewer-main');
    if (!main) return;
    const glow = document.createElement('div');
    glow.className = 'mv-cursor-glow';
    glow.setAttribute('aria-hidden', 'true');
    main.appendChild(glow);
    let raf = 0;
    let pendingX = 0;
    let pendingY = 0;
    const apply = () => {
      raf = 0;
      glow.style.transform = `translate3d(${pendingX}px, ${pendingY}px, 0)`;
    };
    const onMove = (e: MouseEvent) => {
      pendingX = e.clientX;
      pendingY = e.clientY;
      if (raf === 0) raf = requestAnimationFrame(apply);
    };
    main.addEventListener('mousemove', onMove);
    return () => {
      main.removeEventListener('mousemove', onMove);
      if (raf !== 0) cancelAnimationFrame(raf);
      glow.remove();
    };
  }, []);

  // N20 — idle "stay with it" lift. After 30s of no input, body
  // gets .mv-idle which the CSS uses to brighten the atmosphere by 6%
  // and settle the grain. Any keyboard / mouse / scroll event resets.
  useEffect(() => {
    let timer: number | null = null;
    let lastArm = 0;
    const arm = () => {
      const now = Date.now();
      // mousemove/scroll fire at display rate; a 30s idle timer does not
      // need a fresh timeout per event. Re-arm at most every 250ms, so the
      // idle state still lands 30–30.25s after the last input.
      if (timer !== null && now - lastArm < 250) return;
      lastArm = now;
      if (timer !== null) window.clearTimeout(timer);
      if (document.body.classList.contains('mv-idle')) document.body.classList.remove('mv-idle');
      timer = window.setTimeout(() => {
        timer = null;
        document.body.classList.add('mv-idle');
      }, 30_000);
    };
    const events: Array<keyof WindowEventMap> = ['keydown', 'mousemove', 'scroll', 'touchstart', 'pointerdown'];
    events.forEach((ev) => window.addEventListener(ev, arm, { passive: true }));
    arm();
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, arm));
      if (timer !== null) window.clearTimeout(timer);
      document.body.classList.remove('mv-idle');
    };
  }, []);

}
