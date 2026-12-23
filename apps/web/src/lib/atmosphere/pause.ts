// SPDX-License-Identifier: Apache-2.0

/**
 * Atmosphere pause signal.
 *
 * The viewer raises this while a full-screen overlay (editor, presentation,
 * walkable painting world) covers the reader. The painting's depth shader
 * and particle simulation sit behind an opaque or frosted backdrop, so
 * continuing to render them at 30–60 fps burns GPU for motion nobody can
 * see. Render loops subscribe and cancel their rAF while paused, resuming
 * with a fresh timestamp so no multi-second dt is integrated.
 *
 * Kept as a tiny external store (not a prop) so the loops deep inside the
 * atmosphere components can react without rebuilding their WebGL context.
 */

let paused = false;
const listeners = new Set<(paused: boolean) => void>();

/** True while the atmosphere is covered by a full-screen overlay. */
export function isAtmospherePaused(): boolean {
  return paused;
}

/** Subscribe to pause/resume transitions. Returns an unsubscribe function. */
export function subscribeAtmospherePaused(listener: (paused: boolean) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Raise or lower the pause signal. No-op when the state is unchanged. */
export function setAtmospherePaused(next: boolean): void {
  if (paused === next) return;
  paused = next;
  for (const listener of [...listeners]) listener(paused);
}
