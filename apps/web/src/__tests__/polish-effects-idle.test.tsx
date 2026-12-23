// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePolishEffects } from '@/hooks/use-polish-effects';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Harness() {
  usePolishEffects();
  return null;
}

describe('usePolishEffects idle timer', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.className = '';
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.className = '';
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('throttles idle-timer re-arms during input bursts and still adds mv-idle 30s after the last input', async () => {
    const setTimeoutSpy = vi.spyOn(window, 'setTimeout');
    const idleArms = () => setTimeoutSpy.mock.calls.filter(([, delay]) => delay === 30_000).length;

    await act(async () => { root.render(<Harness />); });
    expect(idleArms()).toBe(1);
    expect(document.body.classList.contains('mv-idle')).toBe(false);

    await act(async () => { vi.advanceTimersByTime(30_000); });
    expect(document.body.classList.contains('mv-idle')).toBe(true);

    // Burst of input at one instant: the first event re-arms, the rest are
    // throttled (pre-fix every mousemove cleared + recreated the timeout).
    setTimeoutSpy.mockClear();
    await act(async () => {
      for (let i = 0; i < 100; i++) window.dispatchEvent(new Event('mousemove'));
    });
    expect(idleArms()).toBe(1);
    expect(document.body.classList.contains('mv-idle')).toBe(false);

    // After the 250ms window another event re-arms once more.
    await act(async () => { vi.advanceTimersByTime(250); });
    setTimeoutSpy.mockClear();
    await act(async () => {
      for (let i = 0; i < 10; i++) window.dispatchEvent(new Event('scroll'));
    });
    expect(idleArms()).toBe(1);

    // Idle lands 30s after that last re-arm.
    await act(async () => { vi.advanceTimersByTime(30_000); });
    expect(document.body.classList.contains('mv-idle')).toBe(true);
  });
});
