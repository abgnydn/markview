// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from 'vitest';
import {
  isAtmospherePaused,
  setAtmospherePaused,
  subscribeAtmospherePaused,
} from '@/lib/atmosphere/pause';

describe('atmosphere pause signal', () => {
  afterEach(() => setAtmospherePaused(false));

  it('notifies subscribers only on transitions and stops after unsubscribe', () => {
    expect(isAtmospherePaused()).toBe(false);
    const seen: boolean[] = [];
    const off = subscribeAtmospherePaused((paused) => seen.push(paused));

    setAtmospherePaused(true);
    setAtmospherePaused(true);
    expect(isAtmospherePaused()).toBe(true);
    setAtmospherePaused(false);
    expect(seen).toEqual([true, false]);

    off();
    setAtmospherePaused(true);
    expect(seen).toEqual([true, false]);
    expect(isAtmospherePaused()).toBe(true);
  });
});
