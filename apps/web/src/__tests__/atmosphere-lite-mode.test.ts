// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ATMOSPHERE_LITE_EVENT,
  ATMOSPHERE_LITE_STORAGE_KEY,
  getAtmosphereQualityProfile,
  getStoredLitePreference,
  isConstrainedGraphicsDevice,
  isLiteGraphicsActive,
  isTouchOnlyDevice,
  prefersLiteGraphics,
  readGraphicsEnvironment,
  setLiteGraphicsPreference,
  subscribeLiteGraphics,
  type GraphicsEnvironment,
} from '@/lib/atmosphere/lite-mode';
import { canUseMlDepth } from '@/lib/atmosphere/depth';
import {
  EMBEDDINGS_OPT_IN_KEY,
  GENERATIVE_OPT_IN_KEY,
  isLocalAiOptedIn,
} from '@/lib/ai-consent';

const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
const originalNavigator = new Map<string, PropertyDescriptor | undefined>();

function mediaQueryList(media: string, matches: boolean, listeners?: Set<() => void>): MediaQueryList {
  return {
    matches,
    media,
    onchange: null,
    addEventListener: (_type: string, callback: EventListenerOrEventListenerObject | null) => {
      if (listeners && typeof callback === 'function') listeners.add(callback as () => void);
    },
    removeEventListener: (_type: string, callback: EventListenerOrEventListenerObject | null) => {
      if (listeners && typeof callback === 'function') listeners.delete(callback as () => void);
    },
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
}

function setMatchMedia(factory: ((query: string) => MediaQueryList) | undefined): void {
  if (factory) {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn(factory),
    });
  } else {
    delete (window as unknown as { matchMedia?: unknown }).matchMedia;
  }
}

function setNavigatorValue(key: string, value: unknown): void {
  const nav = navigator as unknown as Record<string, unknown>;
  if (!originalNavigator.has(key)) {
    originalNavigator.set(key, Object.getOwnPropertyDescriptor(nav, key));
  }
  Object.defineProperty(nav, key, { configurable: true, value });
}

const desktop: GraphicsEnvironment = {
  reducedMotion: false,
  coarsePointer: false,
  hoverNone: false,
  hardwareConcurrency: 8,
  deviceMemory: 8,
  saveData: false,
};

const phone: GraphicsEnvironment = {
  reducedMotion: false,
  coarsePointer: true,
  hoverNone: true,
  hardwareConcurrency: 8,
  deviceMemory: 8,
  saveData: false,
};

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  if (originalMatchMedia) Object.defineProperty(window, 'matchMedia', originalMatchMedia);
  else delete (window as unknown as { matchMedia?: unknown }).matchMedia;
  const nav = navigator as unknown as Record<string, unknown>;
  for (const [key, descriptor] of originalNavigator) {
    if (descriptor) Object.defineProperty(nav, key, descriptor);
    else delete nav[key];
  }
  originalNavigator.clear();
  vi.restoreAllMocks();
});

describe('atmosphere graphics environment', () => {
  it('recognizes touch-only devices only when both coarse and hoverless', () => {
    expect(isTouchOnlyDevice(phone)).toBe(true);
    expect(isTouchOnlyDevice({ ...phone, hoverNone: false })).toBe(false);
    expect(isTouchOnlyDevice({ ...phone, coarsePointer: false })).toBe(false);
    expect(isTouchOnlyDevice(desktop)).toBe(false);
  });

  it('treats touch, data-saver, low memory, and low core count as constrained', () => {
    expect(isConstrainedGraphicsDevice(desktop)).toBe(false);
    expect(isConstrainedGraphicsDevice(phone)).toBe(true);
    expect(isConstrainedGraphicsDevice({ ...desktop, saveData: true })).toBe(true);
    expect(isConstrainedGraphicsDevice({ ...desktop, deviceMemory: 2 })).toBe(true);
    expect(isConstrainedGraphicsDevice({ ...desktop, hardwareConcurrency: 2 })).toBe(true);
    // Browsers may report 0/unknown core count; that must not look constrained.
    expect(isConstrainedGraphicsDevice({ ...desktop, hardwareConcurrency: 0 })).toBe(false);
    expect(isConstrainedGraphicsDevice({ ...desktop, hardwareConcurrency: null })).toBe(false);
  });

  it('defaults reduced-motion and constrained devices to lite graphics', () => {
    expect(prefersLiteGraphics(desktop)).toBe(false);
    expect(prefersLiteGraphics(phone)).toBe(true);
    expect(prefersLiteGraphics({ ...desktop, reducedMotion: true })).toBe(true);
    expect(prefersLiteGraphics({ ...desktop, saveData: true })).toBe(true);
  });

  it('reads media queries and navigator hints', () => {
    setMatchMedia((query) => mediaQueryList(
      query,
      query === '(pointer: coarse)' || query === '(prefers-reduced-motion: reduce)',
    ));
    setNavigatorValue('hardwareConcurrency', 2);
    setNavigatorValue('deviceMemory', 2);
    setNavigatorValue('connection', { saveData: true });

    expect(readGraphicsEnvironment()).toEqual({
      reducedMotion: true,
      coarsePointer: true,
      hoverNone: false,
      hardwareConcurrency: 2,
      deviceMemory: 2,
      saveData: true,
    });
  });

  it('treats a missing window as an unconstrained desktop environment', () => {
    vi.stubGlobal('window', undefined);
    expect(readGraphicsEnvironment()).toEqual({
      reducedMotion: false,
      coarsePointer: false,
      hoverNone: false,
      hardwareConcurrency: null,
      deviceMemory: null,
      saveData: false,
    });
  });
});

describe('lite preference persistence', () => {
  it('lets an explicit stored choice override the device default', () => {
    expect(getStoredLitePreference()).toBeNull();
    expect(isLiteGraphicsActive(desktop)).toBe(false);
    expect(isLiteGraphicsActive(phone)).toBe(true);

    localStorage.setItem(ATMOSPHERE_LITE_STORAGE_KEY, '0');
    expect(getStoredLitePreference()).toBe(false);
    expect(isLiteGraphicsActive(phone)).toBe(false);

    localStorage.setItem(ATMOSPHERE_LITE_STORAGE_KEY, '1');
    expect(getStoredLitePreference()).toBe(true);
    expect(isLiteGraphicsActive(desktop)).toBe(true);

    // Unknown values are ignored rather than treated as an explicit choice.
    localStorage.setItem(ATMOSPHERE_LITE_STORAGE_KEY, 'yes');
    expect(getStoredLitePreference()).toBeNull();
    expect(isLiteGraphicsActive(phone)).toBe(true);
  });

  it('persists toggles and notifies listeners', () => {
    const listener = vi.fn();
    window.addEventListener(ATMOSPHERE_LITE_EVENT, listener);

    setLiteGraphicsPreference(true);
    expect(localStorage.getItem(ATMOSPHERE_LITE_STORAGE_KEY)).toBe('1');
    expect(listener).toHaveBeenCalledTimes(1);

    setLiteGraphicsPreference(false);
    expect(localStorage.getItem(ATMOSPHERE_LITE_STORAGE_KEY)).toBe('0');
    expect(listener).toHaveBeenCalledTimes(2);

    window.removeEventListener(ATMOSPHERE_LITE_EVENT, listener);
  });

  it('subscribes to events, storage changes for our key, and reduced-motion changes', () => {
    const mediaListeners = new Set<() => void>();
    setMatchMedia((query) => mediaQueryList(query, false, mediaListeners));

    const listener = vi.fn();
    const unsubscribe = subscribeLiteGraphics(listener);

    setLiteGraphicsPreference(true);
    expect(listener).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new StorageEvent('storage', { key: 'some-other-key' }));
    expect(listener).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new StorageEvent('storage', { key: ATMOSPHERE_LITE_STORAGE_KEY }));
    expect(listener).toHaveBeenCalledTimes(2);

    for (const callback of [...mediaListeners]) callback();
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();
    expect(mediaListeners.size).toBe(0);
    setLiteGraphicsPreference(false);
    expect(listener).toHaveBeenCalledTimes(3);
  });
});

describe('full-graphics quality profile', () => {
  it('keeps desktop quality unchanged', () => {
    expect(getAtmosphereQualityProfile(desktop)).toEqual({
      constrained: false,
      dpr: 1.5,
      lowDpr: 1.06,
      frameIntervalMs: 0,
      particleScale: 1,
    });
  });

  it('caps DPR, frame budget, and particles on constrained devices', () => {
    const profile = getAtmosphereQualityProfile(phone);
    expect(profile.constrained).toBe(true);
    expect(profile.dpr).toBe(1);
    expect(profile.lowDpr).toBeLessThan(profile.dpr);
    expect(profile.frameIntervalMs).toBeGreaterThanOrEqual(1000 / 30);
    expect(profile.particleScale).toBeGreaterThan(0);
    expect(profile.particleScale).toBeLessThan(1);
    expect(getAtmosphereQualityProfile({ ...desktop, saveData: true })).toEqual(profile);
  });
});

describe('ML depth consent boundary', () => {
  it('only allows the ML depth model with opt-in on an unconstrained device', () => {
    expect(canUseMlDepth({ optedIn: false, constrained: false })).toBe(false);
    expect(canUseMlDepth({ optedIn: false, constrained: true })).toBe(false);
    expect(canUseMlDepth({ optedIn: true, constrained: true })).toBe(false);
    expect(canUseMlDepth({ optedIn: true, constrained: false })).toBe(true);
  });

  it('defaults to procedural depth until the user opts into local AI', () => {
    setMatchMedia((query) => mediaQueryList(query, false));

    expect(isLocalAiOptedIn()).toBe(false);
    expect(canUseMlDepth()).toBe(false);

    localStorage.setItem(EMBEDDINGS_OPT_IN_KEY, 'true');
    expect(isLocalAiOptedIn()).toBe(true);
    expect(canUseMlDepth()).toBe(true);

    localStorage.clear();
    localStorage.setItem(GENERATIVE_OPT_IN_KEY, 'true');
    expect(isLocalAiOptedIn()).toBe(true);
    expect(canUseMlDepth()).toBe(true);
  });
});
