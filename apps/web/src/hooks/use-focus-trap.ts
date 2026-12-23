// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, type RefObject } from 'react';

const TABBABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function tabbablesInside(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('hidden') && !el.closest('[hidden]'),
  );
}

/**
 * Modal focus containment for dialogs.
 *
 * `aria-modal="true"` tells assistive tech the rest of the page is inert,
 * but the browser still lets Tab walk out behind the overlay. On activation
 * this moves focus into the dialog (unless something inside already has it,
 * e.g. an autoFocus input) and keeps Tab / Shift+Tab cycling inside while
 * open. Pair with `useFocusReturn(true)` to hand focus back on close, and
 * put `tabIndex={-1}` on the container so it can hold focus as a fallback.
 */
export function useFocusTrap<T extends HTMLElement = HTMLDivElement>(
  active: boolean,
): RefObject<T | null> {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    if (!active) return;
    const container = ref.current;
    if (!container) return;

    // Effects run after commit, so an autoFocus child has already claimed
    // focus; only pull focus in when nothing inside the dialog has it.
    if (!container.contains(document.activeElement)) {
      (tabbablesInside(container)[0] ?? container).focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.defaultPrevented) return;
      const items = tabbablesInside(container);
      if (items.length === 0) {
        e.preventDefault();
        container.focus();
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const current = document.activeElement;
      const inside = !!current && container.contains(current);
      if (e.shiftKey) {
        if (!inside || current === first || current === container) {
          e.preventDefault();
          last.focus();
        }
      } else if (!inside || current === last) {
        e.preventDefault();
        first.focus();
      }
    };

    // A document-level listener still catches Tab when focus has fallen to
    // <body> (e.g. the focused button unmounted) and pulls it back in.
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);

  return ref;
}
