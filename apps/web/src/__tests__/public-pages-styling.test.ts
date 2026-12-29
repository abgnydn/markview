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
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      expect(css, `missing rule block for ${selector}`).toMatch(new RegExp(`${escaped}\\s*\\{[^}]*:`));
    }
    for (const file of ["Docs.tsx", "Privacy.tsx", "Terms.tsx"]) {
      const src = fs.readFileSync(path.join(routesDir, file), "utf8");
      expect(src, `${file} should import public-pages.css`).toContain("public-pages.css");
    }
  });

  it("wraps the legal page content in a main landmark", () => {
    for (const file of ["Privacy.tsx", "Terms.tsx"]) {
      const src = fs.readFileSync(path.join(routesDir, file), "utf8");
      expect(src, `${file} should render its content inside <main>`).toContain(
        "<main style={{ padding: '40px 20px 80px', maxWidth: '800px', margin: '0 auto', width: '100%' }}>",
      );
      expect(src, `${file} should close its main landmark before the footer`).toMatch(/<\/main>\s*\n\s*\{\/\* Footer \*\/\}/);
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
    expect(css).toContain("var(--zen-fg-ghost)");
    expect(css.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/#[0-9a-fA-F]{6}/);
  });

  it("keeps the prerendered /docs static body theme-aware too", () => {
    const prerender = fs.readFileSync(path.join(here, "../..", "scripts", "prerender-docs.mjs"), "utf8");
    for (const bare of ["background:#18181b", "color:#d4d4d8", "background:#e5e7eb", "color:#111827", "border:1px solid #3f3f46"]) {
      expect(prerender, `prerender-docs contains bare hardcoded style ${bare}`).not.toContain(bare);
    }
    expect(prerender).toContain("var(--zen-fg-ghost,#18181b)");
    expect(prerender).toContain("var(--zen-fg,#d4d4d8)");
    expect(prerender).toContain("var(--zen-bg-deep,#111827)");
  });
});
