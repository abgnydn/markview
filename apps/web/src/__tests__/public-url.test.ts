// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from 'vitest';
import { PUBLIC_APP_ORIGIN, shareBaseUrl } from '@/lib/public-url';
import { getShareUrl } from '@/lib/collab/room-url';

const tauriGlobal = {
  core: { invoke: async () => null },
  event: { listen: async () => () => {} },
};

describe('share links out of the desktop shell', () => {
  afterEach(() => {
    delete (window as unknown as { __TAURI__?: unknown }).__TAURI__;
  });

  it('uses the current origin in the browser', () => {
    expect(shareBaseUrl()).toBe(window.location.origin);
    expect(getShareUrl('mkv-aabbccddeeff', 'SECRET')).toBe(
      `${window.location.origin}?room=mkv-aabbccddeeff#k=SECRET`,
    );
  });

  it('points at the hosted web app inside Tauri', () => {
    (window as unknown as { __TAURI__?: unknown }).__TAURI__ = tauriGlobal;
    // tauri://localhost (or http://tauri.localhost) can't be opened by a
    // guest — the collab link must use the public origin instead.
    expect(shareBaseUrl()).toBe(PUBLIC_APP_ORIGIN);
    expect(getShareUrl('mkv-aabbccddeeff', 'SECRET')).toBe(
      'https://markview.ai?room=mkv-aabbccddeeff#k=SECRET',
    );
    expect(getShareUrl('mkv-aabbccddeeff')).toBe(
      'https://markview.ai?room=mkv-aabbccddeeff',
    );
  });
});
