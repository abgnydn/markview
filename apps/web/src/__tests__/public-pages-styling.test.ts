import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const routesDir = path.resolve(here, "../routes");
const readCss = () => fs.readFileSync(path.join(routesDir, "public-pages.css"), "utf8");

const REQUIRED_SELECTORS = [
  ".landing",
  ".landing-navbar",
  ".landing-navbar-inner",
  ".landing-navbar-brand",
  ".landing-navbar-logo",
  ".landing-navbar-name",
  ".landing-navbar-links",
  ".landing-navbar-github",
  ".landing-section-title",
  ".landing-eyebrow",
  ".landing-lede",
  ".landing-meta",
  ".landing-legal-content",
  ".landing-template-pre",
  ".landing-cta",
  ".landing-footer",
  ".landing-footer-links",
];

describe("public docs/legal page styling", () => {
  it("defines the classes used by Docs, Privacy, and Terms", () => {
    const css = readCss();
    for (const selector of REQUIRED_SELECTORS) {
      expect(css, `missing ${selector}`).toContain(selector);
    }
    for (const file of ["Docs.tsx", "Privacy.tsx", "Terms.tsx"]) {
      const src = fs.readFileSync(path.join(routesDir, file), "utf8");
      expect(src, `${file} should import public-pages.css`).toContain("public-pages.css");
    }
  });

  it("uses theme tokens rather than hardcoded light-on-dark hex colors", () => {
    const css = readCss();
    for (const file of ["Docs.tsx", "Privacy.tsx", "Terms.tsx"]) {
      const src = fs.readFileSync(path.join(routesDir, file), "utf8");
      expect(src, `${file} contains hardcoded hex color`).not.toMatch(/#[0-9a-fA-F]{6}/);
    }
    expect(css).toContain("var(--zen-fg)");
    expect(css).toContain("var(--zen-fg-soft)");
    expect(css).toContain("var(--zen-accent)");
    expect(css).toContain("var(--zen-fg-ghost)");
  });
});
