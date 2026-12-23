// SPDX-License-Identifier: Apache-2.0

import { isTauri } from '@/lib/tauri/tauri-bridge';

/** Canonical hosted web app — where links shared out of the app must point. */
export const PUBLIC_APP_ORIGIN = 'https://markview.ai';

/**
 * Origin to build user-facing share links on. Inside the Tauri desktop
 * shell `window.location.origin` is `tauri://localhost` (or
 * `http://tauri.localhost` on Windows) — a URL no browser or other person
 * can open — so shared links point at the hosted web app instead. In the
 * browser this stays the current origin (production or local dev).
 */
export function shareBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  return isTauri() ? PUBLIC_APP_ORIGIN : window.location.origin;
}
