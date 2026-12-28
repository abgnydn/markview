import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const css = fs.readFileSync(path.join(here, "../styles/zen-modules/mobile.css"), "utf8");
const mobileMedia = css.slice(css.lastIndexOf("@media (max-width: 640px)"));

describe("mobile collaboration dialogs", () => {
  it("keeps the guest name input at 16px to avoid iOS focus zoom", () => {
    expect(mobileMedia).toMatch(/\.collab-input\s*\{[^}]*font-size:\s*16px/i);
  });

  it("gives dialog controls 44px touch targets on phones", () => {
    expect(mobileMedia).toMatch(/\.collab-dialog-close\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px/i);
    expect(mobileMedia).toMatch(/\.collab-btn-primary,\s*\n?\s*\.collab-btn-danger\s*\{[^}]*min-height:\s*44px/i);
    expect(mobileMedia).toMatch(/\.collab-btn-icon\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px/i);
  });
});
