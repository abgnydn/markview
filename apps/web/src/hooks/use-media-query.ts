// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';

function queryMatches(query: string): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(query).matches;
}

/**
 * Reactive `window.matchMedia(query).matches`. Returns false when
 * matchMedia is unavailable (SSR, jsdom) and stays in sync across resizes
 * and orientation changes via the MediaQueryList change event.
 */
export function useMediaQuery(query: string): boolean {
  const [hit, setHit] = useState(() => queryMatches(query));

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const onChange = () => setHit(mq.matches);
    setHit(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);

  return hit;
}
