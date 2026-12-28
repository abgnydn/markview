import { describe, expect, it } from "vitest";
import {
  ASSET_MAC_ARM,
  ASSET_MAC_X64,
  ASSET_WIN_SETUP,
  DL,
  RELEASES_URL,
  pickDownload,
  resolveDownload,
  type NavigatorHints,
} from "@/lib/desktop-download";

// Frozen ~macOS UA: Apple Silicon Chrome also reports "Intel Mac OS X" here.
const MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const SAFARI_MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15";

describe("desktop download selection", () => {
  it("offers the Apple Silicon build on Apple Silicon Chrome (not Intel)", async () => {
    const nav: NavigatorHints = {
      userAgent: MAC_UA,
      maxTouchPoints: 0,
      userAgentData: {
        platform: "macOS",
        getHighEntropyValues: async () => ({ architecture: "arm" }),
      },
    };
    const sync = pickDownload(nav);
    expect(sync.os).toBe("mac");
    expect(sync.href).toBe(DL(ASSET_MAC_ARM));
    expect(sync.label).toBe("Download for macOS (Apple Silicon)");

    const resolved = await resolveDownload(nav);
    expect(resolved.href).toBe(DL(ASSET_MAC_ARM));
    expect(resolved.macArch).toBe("arm");
    expect(resolved.macArchConfirmed).toBe(true);
  });

  it("offers the Intel build on Intel Chrome when UA-CH reports x86", async () => {
    const nav: NavigatorHints = {
      userAgent: MAC_UA,
      maxTouchPoints: 0,
      userAgentData: {
        platform: "macOS",
        getHighEntropyValues: async () => ({ architecture: "x86" }),
      },
    };
    const resolved = await resolveDownload(nav);
    expect(resolved.href).toBe(DL(ASSET_MAC_X64));
    expect(resolved.label).toBe("Download for macOS (Intel)");
    expect(resolved.macArch).toBe("x64");
    expect(resolved.macArchConfirmed).toBe(true);
  });

  it("defaults to Apple Silicon when UA-CH is unavailable (Safari)", async () => {
    const nav: NavigatorHints = { userAgent: SAFARI_MAC_UA, maxTouchPoints: 0 };
    const sync = pickDownload(nav);
    expect(sync.href).toBe(DL(ASSET_MAC_ARM));
    expect(sync.macArch).toBe("arm");
    expect(sync.macArchConfirmed).toBe(false);
    const resolved = await resolveDownload(nav);
    expect(resolved.href).toBe(DL(ASSET_MAC_ARM));
    expect(resolved.macArchConfirmed).toBe(false);
  });

  it("falls back to the safe default when UA-CH rejects", async () => {
    const nav: NavigatorHints = {
      userAgent: MAC_UA,
      userAgentData: {
        platform: "macOS",
        getHighEntropyValues: async () => {
          throw new Error("blocked");
        },
      },
    };
    const resolved = await resolveDownload(nav);
    expect(resolved.href).toBe(DL(ASSET_MAC_ARM));
  });

  it("points iPadOS (desktop UA, touch) at the release list, not a .dmg", () => {
    const nav: NavigatorHints = { userAgent: MAC_UA, maxTouchPoints: 5 };
    const target = pickDownload(nav);
    expect(target.href).toBe(RELEASES_URL);
    expect(target.label).toBe("Desktop downloads");
  });

  it("keeps Windows, Linux, iOS, and SSR fallbacks", () => {
    const win = pickDownload({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" });
    expect(win.href).toBe(DL(ASSET_WIN_SETUP));
    expect(win.os).toBe("windows");

    const linux = pickDownload({ userAgent: "Mozilla/5.0 (X11; Linux x86_64)" });
    expect(linux.os).toBe("linux");
    expect(linux.href).toContain("amd64.AppImage");

    const iphone = pickDownload({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)" });
    expect(iphone.href).toBe(RELEASES_URL);

    // Passing null simulates SSR/no-navigator; an explicit undefined would
    // fall through to the default parameter (the real navigator under jsdom).
    const ssr = pickDownload(null);
    expect(ssr.href).toBe(RELEASES_URL);
    expect(ssr.label).toBe("Download for desktop");
  });
});
