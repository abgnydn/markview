// SPDX-License-Identifier: Apache-2.0

import React, { useEffect, useState, useRef, useCallback } from 'react';
import type { TocHeading } from '@/lib/markdown/pipeline';

interface TocProps {
  headings: TocHeading[];
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Table of contents with scroll-spy. Listens to the scroll container
 * and on every frame picks the heading whose top has most recently
 * passed the 28% mark of the container — that's the "current section."
 *
 * Why not IntersectionObserver: with rootMargin tuned to mid-page the
 * observer goes silent between hits and the active item gets stuck
 * (especially for long sections where no other heading is in the active
 * band). A scroll-driven pick is dumb but always correct.
 */
export function TableOfContents({ headings, scrollContainerRef }: TocProps) {
  const [activeId, setActiveId] = useState<string>('');
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (headings.length === 0) {
      setActiveId('');
      return;
    }
    // Listen on BOTH window and the candidate container — zen.css sets
    // .viewer-main { overflow: visible } so the body scrolls, but on
    // some layouts the container itself is the scroller. Cheap to
    // listen on both; only one fires per scroll.
    const container = scrollContainerRef?.current;

    // Resolve once: getElementById per heading per frame was O(headings)
    // DOM lookups on every scroll frame of a long document. Pairs keep
    // document order, which is what makes the binary search below valid.
    const pairs = headings
      .map((h) => ({ id: h.id, el: document.getElementById(h.id) }))
      .filter((p): p is { id: string; el: HTMLElement } => p.el !== null);

    let raf = 0;
    const recompute = () => {
      raf = 0;
      // The reference frame is the viewport. Headings live in normal
      // flow, so their getBoundingClientRect().top tracks the window's
      // scroll regardless of which element actually scrolls.
      const triggerY = window.innerHeight * 0.28;

      let active = headings[0]?.id ?? '';
      // Heading tops are monotonically non-decreasing in document order:
      // binary-search the last heading above the trigger line instead of
      // reading every rect (hundreds of forced layout reads per frame on
      // a large doc).
      let lo = 0;
      let hi = pairs.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (pairs[mid].el.getBoundingClientRect().top <= triggerY) {
          active = pairs[mid].id;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      setActiveId((prev) => (prev === active ? prev : active));
    };

    const onScroll = () => {
      if (raf !== 0) return;
      raf = requestAnimationFrame(recompute);
    };

    recompute();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    container?.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      container?.removeEventListener('scroll', onScroll);
      if (raf !== 0) cancelAnimationFrame(raf);
    };
  }, [headings, scrollContainerRef]);

  // Keep the active TOC item in view inside the nav itself — useful for
  // long docs where the TOC scrolls.
  useEffect(() => {
    if (!activeId || !navRef.current) return;
    const link = navRef.current.querySelector<HTMLElement>(`[data-toc-id="${activeId}"]`);
    if (!link) return;
    const navRect = navRef.current.getBoundingClientRect();
    const linkRect = link.getBoundingClientRect();
    if (linkRect.top < navRect.top || linkRect.bottom > navRect.bottom) {
      link.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [activeId]);

  const handleClick = useCallback(
    (id: string) => {
      const el = document.getElementById(id);
      if (!el) return;
      // scrollIntoView, not a rect-derived offset: long documents use
      // content-visibility, so an offscreen heading's rect is only an
      // estimate and offset math from it lands in the wrong place. The
      // browser forces the target to lay out and scrolls to its real
      // position; scroll-margin-top in zen.css keeps it below the edge.
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveId(id);
    },
    [],
  );

  if (headings.length === 0) {
    return (
      <aside className="toc">
        <div className="toc-skeleton">
          <div className="skeleton-line" style={{ width: '50%' }} />
          <div className="skeleton-line" style={{ width: '80%' }} />
          <div className="skeleton-line" style={{ width: '65%' }} />
          <div className="skeleton-line" style={{ width: '90%' }} />
          <div className="skeleton-line" style={{ width: '55%' }} />
          <div className="skeleton-line" style={{ width: '70%' }} />
          <div className="skeleton-line" style={{ width: '45%' }} />
          <div className="skeleton-line" style={{ width: '75%' }} />
        </div>
      </aside>
    );
  }

  return (
    <aside className="toc">
      <div className="toc-header">
        <h3 className="toc-title">On this page</h3>
      </div>
      <nav className="toc-nav" ref={navRef}>
        {headings.map((heading, i) => (
          <button
            key={`${heading.id}-${i}`}
            data-toc-id={heading.id}
            className={`toc-item toc-item-level-${heading.level} ${
              activeId === heading.id ? 'toc-item-active' : ''
            }`}
            onClick={() => handleClick(heading.id)}
          >
            {heading.text}
          </button>
        ))}
      </nav>
    </aside>
  );
}
