// SPDX-License-Identifier: Apache-2.0

/**
 * Pick the best-fit desktop download asset for the visitor.
 *
 * Why this lives outside the landing component: macOS user-agent strings are
 * frozen to "Intel Mac OS X" even on Apple Silicon, and `navigator.platform`
 * reports "MacIntel" there too. Testing `/Intel/` against the UA (what the
 * landing used to do) therefore offered the x64 .dmg to every Mac visitor,
 * including Apple Silicon users. Chromium's User-Agent Client Hints expose the
 * real CPU architecture (`arm` / `x86`); when they are unavailable (Safari,
 * Firefox) we default to the Apple Silicon build and the landing surfaces an
 * explicit Intel link.
 *
 * Asset names track the desktop app version (tauri.conf.json) — keep these in
 * sync with the `desktop-v<version>` release that publishes them. Unknown
 * user-agents fall back to the release page so the visitor can browse the
 * asset list.
 */

import { DESKTOP_VERSION } from './version';

export const RELEASES_URL = 'https://github.com/abgnydn/markview/releases/latest';
export const DL = (asset: string) =>
  `https://github.com/abgnydn/markview/releases/latest/download/${asset}`;

// MUST match the version of the latest published desktop-v* release —
// `releases/latest/download/` only resolves assets of that release, so a
// stale/premature version here means every download button 404s. Bump this
// together with tagging a new desktop release.
export const ASSET_MAC_ARM = `MarkView_${DESKTOP_VERSION}_aarch64.dmg`;
export const ASSET_MAC_X64 = `MarkView_${DESKTOP_VERSION}_x64.dmg`;
export const ASSET_WIN_SETUP = `MarkView_${DESKTOP_VERSION}_x64-setup.exe`;
export const ASSET_LINUX_APPIMAGE = `MarkView_${DESKTOP_VERSION}_amd64.AppImage`;

export type DesktopOs = 'mac' | 'windows' | 'linux';
export type MacArch = 'arm' | 'x64';

export interface DownloadTarget {
  href: string;
  label: string;
  tooltip: string;
  os?: DesktopOs;
  /** Set on macOS targets; undefined for `releases/latest` fallbacks. */
  macArch?: MacArch;
  /** True when UA-CH reported the architecture (Chromium), false when guessed. */
  macArchConfirmed?: boolean;
}

/** Minimal structural view of the browser globals we read (testable). */
export interface NavigatorHints {
  userAgent: string;
  maxTouchPoints?: number;
  userAgentData?: {
    platform?: string;
    getHighEntropyValues?: (hints: string[]) => Promise<{ architecture?: string }>;
  };
}

function defaultNavigator(): NavigatorHints | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return navigator as unknown as NavigatorHints;
}

export function pickDownload(
  nav: NavigatorHints | null | undefined = defaultNavigator(),
  opts: { macArch?: MacArch; macArchConfirmed?: boolean } = {},
): DownloadTarget {
  if (!nav) {
    return { href: RELEASES_URL, label: 'Download for desktop', tooltip: '' };
  }
  const ua = nav.userAgent;
  const platform = nav.userAgentData?.platform ?? '';

  // Phones/tablets can't run the desktop binaries, and iPadOS/iOS carry
  // "like Mac OS X" in the UA — which would otherwise match the Mac branch
  // and offer a .dmg. Point them at the release list instead of a dead
  // download (the web app they're already on is the real answer).
  const isMobile = /iPhone|iPad|iPod|Android/i.test(ua)
    || (/Mac/i.test(ua) && (nav.maxTouchPoints ?? 0) > 1); // iPadOS 13+ desktop UA
  if (isMobile) {
    return { href: RELEASES_URL, label: 'Desktop downloads', tooltip: 'Native builds for macOS, Windows, and Linux' };
  }

  const isMac = /Mac/i.test(ua) || /macOS/i.test(platform);
  const isWindows = /Windows/i.test(ua) || /Windows/i.test(platform);
  const isLinux = !isMac && !isWindows && (/Linux/i.test(ua) || /Linux/i.test(platform));

  if (isMac) {
    // Default Apple Silicon for unconfirmed Macs (most Macs in use today), but
    // never let a UA token imply Intel — the arch comes from UA-CH or the
    // explicit alt link rendered by the landing.
    const arch: MacArch = opts.macArch ?? 'arm';
    const confirmed = opts.macArchConfirmed ?? false;
    if (arch === 'x64') {
      return {
        href: DL(ASSET_MAC_X64),
        label: 'Download for macOS (Intel)',
        tooltip: `${ASSET_MAC_X64} · Apache-2.0`,
        os: 'mac',
        macArch: 'x64',
        macArchConfirmed: confirmed,
      };
    }
    return {
      href: DL(ASSET_MAC_ARM),
      label: 'Download for macOS (Apple Silicon)',
      tooltip: `${ASSET_MAC_ARM} · Apache-2.0`,
      os: 'mac',
      macArch: 'arm',
      macArchConfirmed: confirmed,
    };
  }
  if (isWindows) {
    return { href: DL(ASSET_WIN_SETUP), label: 'Download for Windows', tooltip: `${ASSET_WIN_SETUP} · Apache-2.0`, os: 'windows' };
  }
  if (isLinux) {
    return { href: DL(ASSET_LINUX_APPIMAGE), label: 'Download for Linux', tooltip: `${ASSET_LINUX_APPIMAGE} · Apache-2.0`, os: 'linux' };
  }
  return { href: RELEASES_URL, label: 'Download for desktop', tooltip: 'Pick the build for your OS' };
}

/**
 * Refine a macOS download target with Chromium's high-entropy CPU
 * architecture. Resolves to the original target when unavailable.
 */
export async function resolveDownload(
  nav: NavigatorHints | null | undefined = defaultNavigator(),
): Promise<DownloadTarget> {
  const initial = pickDownload(nav);
  if (!nav || initial.os !== 'mac') return initial;
  const uad = nav.userAgentData;
  if (!uad?.getHighEntropyValues) return initial;
  try {
    const { architecture } = await uad.getHighEntropyValues(['architecture']);
    if (architecture === 'x86') {
      return pickDownload(nav, { macArch: 'x64', macArchConfirmed: true });
    }
    if (architecture === 'arm') {
      return pickDownload(nav, { macArch: 'arm', macArchConfirmed: true });
    }
  } catch {
    // Permission/feature failure — keep the safe default target.
  }
  return initial;
}
