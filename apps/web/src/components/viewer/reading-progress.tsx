
import { useEffect, useRef } from 'react';

export function ReadingProgress() {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;

    // Write the width straight to the DOM — no React state, so a scroll
    // never triggers a re-render/reconcile on the hot path (that churn
    // dirtied layout each frame and compounded jank, especially with an
    // atmosphere's render loops running).
    const apply = () => {
      raf = 0;
      const bar = barRef.current;
      if (!bar) return;
      // zen.css sets .viewer-main { overflow: visible }, so the window
      // is the scroller: the document root owns scrollTop/scrollHeight
      // and the viewport height is window.innerHeight. A document
      // shorter than the viewport gives max <= 0 → 0% → opacity 0.
      const root = document.documentElement;
      const max = root.scrollHeight - window.innerHeight;
      const pct = max <= 0 ? 0 : Math.min(100, (root.scrollTop / max) * 100);
      bar.style.width = `${pct}%`;
      bar.style.opacity = pct <= 0 ? '0' : '';
    };
    // Coalesce bursts of scroll events into a single write per frame.
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(apply); };

    // The window owns the scroll — a listener on .viewer-main never
    // fires (its scrollTop/scrollHeight are frozen by overflow: visible).
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    apply();
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="reading-progress">
      <div className="reading-progress-bar" ref={barRef} style={{ width: '0%', opacity: 0 }} />
    </div>
  );
}
