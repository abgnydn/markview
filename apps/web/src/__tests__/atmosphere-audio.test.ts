import { afterEach, describe, expect, test } from 'vitest';
import {
  getAtmosphereSignal,
  isAtmosphereAudioPlaying,
  playUiSound,
  setAtmosphereAudio,
  setAtmosphereMuted,
  unlockAtmosphereAudio,
} from '@/lib/atmosphere/audio';

const originalWindow = globalThis.window;

afterEach(() => {
  if (originalWindow === undefined) {
    delete (globalThis as { window?: unknown }).window;
  } else {
    globalThis.window = originalWindow;
  }
  setAtmosphereMuted(false);
  setAtmosphereAudio('none');
});

describe('atmosphere audio without Web Audio', () => {
  test('keeps the viewer usable when AudioContext is missing', () => {
    delete (globalThis as { window?: unknown }).window;
    expect(() => {
      setAtmosphereAudio('snow');
      unlockAtmosphereAudio();
      playUiSound('tick');
      setAtmosphereMuted(true);
      setAtmosphereMuted(false);
      setAtmosphereAudio('none');
    }).not.toThrow();
    expect(isAtmosphereAudioPlaying()).toBe(false);
    expect(getAtmosphereSignal()).toBeNull();
  });

  test('keeps the viewer usable when AudioContext construction fails', () => {
    (globalThis as { window?: unknown }).window = {
      AudioContext: class {
        constructor() {
          throw new Error('audio disabled');
        }
      },
    };
    expect(() => setAtmosphereAudio('rain')).not.toThrow();
    expect(isAtmosphereAudioPlaying()).toBe(false);
    expect(getAtmosphereSignal()).toBeNull();
  });
});
