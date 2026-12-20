// SPDX-License-Identifier: Apache-2.0

/**
 * Atmosphere graphics quality selection.
 *
 * Full mode runs a full-screen depth shader (~37 texture fetches per pixel),
 * 1,300–1,600 CPU-simulated particles, and several composited CSS layers.
 * That is comfortable on a desktop GPU but not on a phone: touch devices have
 * no hover cursor for the depth layer to follow, and the simulation plus
 * shader can drop them to single-digit FPS while heating the device and
 * draining the battery. Touch-only and constrained devices therefore default
 * to the static "lite" painting. An explicit user choice always wins.
 */

export const ATMOSPHERE_LITE_STORAGE_KEY = 'mv-atmosphere-lite';
export const ATMOSPHERE_LITE_EVENT = 'markview:atmosphere-lite';

export interface GraphicsEnvironment {
  reducedMotion: boolean;
  coarsePointer: boolean;
  hoverNone: boolean;
  hardwareConcurrency: number | null;
  deviceMemory: number | null;
  saveData: boolean;
}

interface NetworkInformationLike {
  saveData?: boolean;
}

type NavigatorWithHints = Navigator & {
  deviceMemory?: number;
  connection?: NetworkInformationLike;
};

const DESKTOP_ENVIRONMENT: GraphicsEnvironment = {
  reducedMotion: false,
  coarsePointer: false,
  hoverNone: false,
  hardwareConcurrency: null,
  deviceMemory: null,
  saveData: false,
};

/** Read the capability hints relevant to the atmosphere renderer. */
export function readGraphicsEnvironment(): GraphicsEnvironment {
  if (typeof window === 'undefined') return { ...DESKTOP_ENVIRONMENT };
  let reducedMotion = false;
  let coarsePointer = false;
  let hoverNone = false;
  try {
    reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    hoverNone = window.matchMedia('(hover: none)').matches;
  } catch {
    /* matchMedia unavailable — keep conservative defaults */
  }
  const nav = typeof navigator !== 'undefined' ? (navigator as NavigatorWithHints) : undefined;
  const deviceMemory = typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : null;
  const hardwareConcurrency = typeof nav?.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null;
  const saveData = nav?.connection?.saveData === true;
  return { reducedMotion, coarsePointer, hoverNone, hardwareConcurrency, deviceMemory, saveData };
}

/** True for touch-only phones/tablets: no hover-capable fine pointer. */
export function isTouchOnlyDevice(env: GraphicsEnvironment = readGraphicsEnvironment()): boolean {
  return env.hoverNone && env.coarsePointer;
}

/**
 * True when the full WebGL scene should never be the default: touch-only
 * devices, data-saver mode, or clearly constrained hardware (≤2 GB memory or
 * ≤2 logical cores). The user can still opt into full graphics explicitly.
 */
export function isConstrainedGraphicsDevice(env: GraphicsEnvironment = readGraphicsEnvironment()): boolean {
  if (isTouchOnlyDevice(env)) return true;
  if (env.saveData) return true;
  if (env.deviceMemory !== null && env.deviceMemory <= 2) return true;
  if (env.hardwareConcurrency !== null && env.hardwareConcurrency > 0 && env.hardwareConcurrency <= 2) return true;
  return false;
}

/** Default quality when the user has not made an explicit choice. */
export function prefersLiteGraphics(env: GraphicsEnvironment = readGraphicsEnvironment()): boolean {
  return env.reducedMotion || isConstrainedGraphicsDevice(env);
}

export interface AtmosphereQualityProfile {
  /** True when the device should run the reduced full-graphics budget. */
  constrained: boolean;
  /** Largest DPR the full-screen atmosphere WebGL layers may render at. */
  dpr: number;
  /** Lower DPR tier offered by the depth governor (still capped by `dpr`). */
  lowDpr: number;
  /** Minimum ms between frames in full-graphics loops (0 = display cadence). */
  frameIntervalMs: number;
  /** Fraction of the configured particle population to simulate. */
  particleScale: number;
}

const FULL_QUALITY: AtmosphereQualityProfile = {
  constrained: false,
  dpr: 1.5,
  lowDpr: 1.06,
  frameIntervalMs: 0,
  particleScale: 1,
};

// Explicitly enabling full graphics on a phone should still be usable: cap
// fill-rate at 1x, halve the frame budget to 30fps, and keep 40% of the
// particles. The lite static painting remains the default there.
const CONSTRAINED_QUALITY: AtmosphereQualityProfile = {
  constrained: true,
  dpr: 1,
  lowDpr: 0.75,
  frameIntervalMs: 1000 / 30,
  particleScale: 0.4,
};

/** Render budget for full graphics when the user has not enabled lite. */
export function getAtmosphereQualityProfile(
  env: GraphicsEnvironment = readGraphicsEnvironment(),
): AtmosphereQualityProfile {
  return isConstrainedGraphicsDevice(env) ? { ...CONSTRAINED_QUALITY } : { ...FULL_QUALITY };
}

/** Explicit user preference, or null when no choice has been saved. */
export function getStoredLitePreference(): boolean | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ATMOSPHERE_LITE_STORAGE_KEY);
    if (raw === '1') return true;
    if (raw === '0') return false;
  } catch {
    /* storage blocked — fall back to the environment default */
  }
  return null;
}

/** True when lite graphics is active: explicit choice wins over device default. */
export function isLiteGraphicsActive(env: GraphicsEnvironment = readGraphicsEnvironment()): boolean {
  return getStoredLitePreference() ?? prefersLiteGraphics(env);
}

/** Persist an explicit choice and notify mounted atmosphere components. */
export function setLiteGraphicsPreference(lite: boolean): void {
  try {
    localStorage.setItem(ATMOSPHERE_LITE_STORAGE_KEY, lite ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ATMOSPHERE_LITE_EVENT));
  }
}

/**
 * Listen for anything that can change `isLiteGraphicsActive()`: our custom
 * event, an override written in another tab, or the OS reduced-motion setting.
 */
export function subscribeLiteGraphics(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === ATMOSPHERE_LITE_STORAGE_KEY) listener();
  };
  let mql: MediaQueryList | null = null;
  try {
    mql = window.matchMedia('(prefers-reduced-motion: reduce)');
  } catch {
    /* matchMedia unavailable */
  }
  window.addEventListener(ATMOSPHERE_LITE_EVENT, listener);
  window.addEventListener('storage', onStorage);
  try {
    mql?.addEventListener('change', listener);
  } catch {
    /* older engines without MediaQueryList events */
  }
  return () => {
    window.removeEventListener(ATMOSPHERE_LITE_EVENT, listener);
    window.removeEventListener('storage', onStorage);
    try {
      mql?.removeEventListener('change', listener);
    } catch {
      /* ignore */
    }
  };
}
