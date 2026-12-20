// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EMBEDDINGS_OPT_IN_EVENT,
  EMBEDDINGS_OPT_IN_KEY,
  GENERATIVE_OPT_IN_KEY,
  isEmbeddingsOptedIn,
  setEmbeddingsOptedIn,
} from '@/lib/ai-consent';
import { backfillWorkspace, embedQuery } from '@/lib/embeddings';

afterEach(() => {
  localStorage.clear();
});

describe('on-device model opt-in', () => {
  it('defaults to off and never downloads without consent', async () => {
    expect(isEmbeddingsOptedIn()).toBe(false);
    expect(await backfillWorkspace('workspace-1')).toEqual({ embedded: 0, skipped: 0 });
    await expect(embedQuery('what did I write about testing?')).rejects.toThrow(/not enabled/i);
  });

  it('honours explicit embedding and generative opt-ins', () => {
    localStorage.setItem(GENERATIVE_OPT_IN_KEY, 'true');
    expect(isEmbeddingsOptedIn()).toBe(true);
    localStorage.clear();
    expect(isEmbeddingsOptedIn()).toBe(false);
    localStorage.setItem(EMBEDDINGS_OPT_IN_KEY, 'true');
    expect(isEmbeddingsOptedIn()).toBe(true);
  });

  it('dispatches an event so lazy backfill can wake after opt-in', () => {
    const listener = vi.fn();
    window.addEventListener(EMBEDDINGS_OPT_IN_EVENT, listener);
    setEmbeddingsOptedIn(true);
    window.removeEventListener(EMBEDDINGS_OPT_IN_EVENT, listener);
    expect(listener).toHaveBeenCalledTimes(1);
    expect((listener.mock.calls[0][0] as CustomEvent<boolean>).detail).toBe(true);
    setEmbeddingsOptedIn(false);
    expect(isEmbeddingsOptedIn()).toBe(false);
  });
});
