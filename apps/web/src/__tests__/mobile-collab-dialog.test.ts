import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const css = fs.readFileSync(path.join(here, "../styles/zen-modules/mobile.css"), "utf8");
const collabCss = fs.readFileSync(path.join(here, "../components/collab/collab.css"), "utf8");
const marker = "@media (max-width: 640px), (hover: none) and (pointer: coarse)";
const mobileMedia = css.slice(css.indexOf(marker));

describe("mobile collaboration dialogs", () => {
  it("keeps the guest name input at 16px to avoid iOS focus zoom on phones and landscape touch screens", () => {
    expect(css).toContain(marker);
    expect(mobileMedia).toMatch(/\.collab-input\s*\{[^}]*font-size:\s*16px/i);
  });

  it("gives dialog controls 44px touch targets on phones", () => {
    expect(mobileMedia).toMatch(/\.collab-dialog-close\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px/i);
    expect(mobileMedia).toMatch(/\.collab-btn-primary,\s*\n?\s*\.collab-btn-danger\s*\{[^}]*min-height:\s*44px/i);
    expect(mobileMedia).toMatch(/\.collab-btn-icon\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px/i);
  });

  it("stacks the dialog overlay above the mobile sidebar drawer", () => {
    const overlayRule = collabCss.match(/\.collab-dialog-overlay\s*\{([^}]*)\}/)?.[1] ?? "";
    const zIndex = Number(overlayRule.match(/z-index:\s*(\d+)/)?.[1] ?? 0);
    expect(zIndex).toBeGreaterThan(1001);
  });
});
