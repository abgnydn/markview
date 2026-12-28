// SPDX-License-Identifier: Apache-2.0
//
// Regression test for the prerender metadata bug: prerender-projects and
// prerender-per-slug used to APPEND a second OG/canonical/JSON-LD block to
// the homepage shell, leaving two canonicals, two og:urls and the homepage
// SoftwareApplication JSON-LD on inner pages.
//
// Runs the real prerender scripts against an isolated temp OUT dir.

import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webRoot = path.resolve(scriptsDir, "..");
const ORIGIN = "https://markview.ai";

let tmpOut;
let pages;

function readHead(html) {
  const m = html.match(/<head>([\s\S]*?)<\/head>/i);
  if (!m) throw new Error("no <head> in generated HTML");
  return m[1];
}

function count(head, re) {
  return (head.match(new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`)) || []).length;
}

function parsePage(html) {
  const head = readHead(html);
  const canonicals = [...head.matchAll(/<link\s+rel="canonical"\s+href="([^"]*)"/gi)].map((m) => m[1]);
  const ldMatches = [...head.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
  const ld = ldMatches.map((m) => JSON.parse(m[1]));
  return {
    html,
    head,
    canonicals,
    ld,
    title: (html.match(/<title>([^<]*)<\/title>/gi) || []).length,
    description: count(head, /<meta\s+name="description"/i),
    ogTitle: count(head, /<meta\s+property="og:title"/i),
    ogDescription: count(head, /<meta\s+property="og:description"/i),
    ogUrl: count(head, /<meta\s+property="og:url"/i),
    ogType: count(head, /<meta\s+property="og:type"/i),
    ogImage: count(head, /<meta\s+property="og:image"/i),
    twitterCard: count(head, /<meta\s+name="twitter:card"/i),
    twitterTitle: count(head, /<meta\s+name="twitter:title"/i),
    twitterDescription: count(head, /<meta\s+name="twitter:description"/i),
    robots: count(head, /<meta\s+name="robots"/i),
    root: html.match(/<div id="root">([\s\S]*?)<\/div>\s*(?:<!--[\s\S]*?-->)?\s*<\/body>/i)?.[1] ?? "",
  };
}

function expectSingleHead(p) {
  expect(p.title, "title count").toBe(1);
  expect(p.description, "meta description count").toBe(1);
  expect(p.canonicals, "canonical count").toHaveLength(1);
  expect(p.ogTitle, "og:title count").toBe(1);
  expect(p.ogDescription, "og:description count").toBe(1);
  expect(p.ogUrl, "og:url count").toBe(1);
  expect(p.ogType, "og:type count").toBe(1);
  expect(p.ogImage, "og:image count").toBe(1);
  expect(p.twitterCard, "twitter:card count").toBe(1);
  expect(p.twitterTitle, "twitter:title count").toBe(1);
  expect(p.twitterDescription, "twitter:description count").toBe(1);
  expect(p.ld.length, "ld+json count").toBe(1);
  expect(p.robots, "robots count").toBe(1);
}

beforeAll(() => {
  tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), "markview-seo-"));
  fs.copyFileSync(path.join(webRoot, "index.html"), path.join(tmpOut, "index.html"));
  fs.mkdirSync(path.join(tmpOut, "portfolio"), { recursive: true });
  fs.writeFileSync(
    path.join(tmpOut, "portfolio", "index.json"),
    JSON.stringify({
      generated_at: "2026-12-24T00:00:00.000Z",
      project_count: 2,
      activity_90d_total: 4,
      activity_90d: { alpha: 2, beta: 2 },
      categories: { tooling: { label: "Tooling", color: "#94a3b8" } },
      projects: [
        {
          slug: "alpha",
          name: "Alpha",
          tagline: "Alpha tagline",
          lede: "Alpha lede that is comfortably longer than forty characters for meta.",
          repo_url: "https://github.com/abgnydn/alpha",
          live_url: "https://alpha.example",
          language: "TypeScript",
          stars: 3,
          commits_30d: 2,
          commits_synced: 12,
          last_commit: { date: "2026-12-20T10:00:00Z" },
          featured: true,
          order: 1,
          tags: ["tooling"],
          topics: ["markdown"],
        },
        {
          slug: "beta",
          name: "Beta",
          tagline: "Beta tagline",
          repo_url: "https://github.com/abgnydn/beta",
          language: "Rust",
          stars: 0,
          commits_30d: 0,
          commits_synced: 4,
          tags: [],
          topics: [],
        },
      ],
    }),
  );

  const env = { ...process.env, MARKVIEW_OUT_DIR: tmpOut };
  for (const script of ["prerender-projects.mjs", "prerender-per-slug.mjs", "prerender-legal.mjs", "prerender-docs.mjs"]) {
    execFileSync(process.execPath, [path.join(scriptsDir, script)], { env, stdio: "pipe" });
  }

  pages = {
    home: parsePage(fs.readFileSync(path.join(tmpOut, "index.html"), "utf8")),
    projects: parsePage(fs.readFileSync(path.join(tmpOut, "projects", "index.html"), "utf8")),
    alpha: parsePage(fs.readFileSync(path.join(tmpOut, "p", "alpha", "index.html"), "utf8")),
    privacy: parsePage(fs.readFileSync(path.join(tmpOut, "privacy", "index.html"), "utf8")),
    terms: parsePage(fs.readFileSync(path.join(tmpOut, "terms", "index.html"), "utf8")),
    docs: parsePage(fs.readFileSync(path.join(tmpOut, "docs", "index.html"), "utf8")),
    sitemap: fs.readFileSync(path.join(tmpOut, "sitemap.xml"), "utf8"),
  };
});

afterAll(() => {
  if (tmpOut) fs.rmSync(tmpOut, { recursive: true, force: true });
});

describe("prerendered pages replace homepage head metadata", () => {
  it("home keeps a single SoftwareApplication head", () => {
    expectSingleHead({ ...pages.home, robots: 1 });
    expect(pages.home.canonicals[0]).toBe(`${ORIGIN}/`);
    expect(pages.home.ld[0]["@type"]).toBe("SoftwareApplication");
  });

  it("projects has one self-referencing canonical/OG/Twitter/JSON-LD", () => {
    const p = pages.projects;
    expectSingleHead(p);
    expect(p.canonicals[0]).toBe(`${ORIGIN}/projects/`);
    expect(p.head).toContain(`<meta property="og:url" content="${ORIGIN}/projects/" />`);
    expect(p.ld[0]["@type"]).toBe("CollectionPage");
    expect(p.ld[0].url).toBe(`${ORIGIN}/projects/`);
    expect(p.head).not.toContain("Markdown editor that stays on your machine");
    expect(p.html).toMatch(/<div id="root">\s*<main class="prerendered-shell">/);
    expect(p.html).toContain("Alpha");
  });

  it("project page has one canonical and SoftwareSourceCode JSON-LD", () => {
    const p = pages.alpha;
    expectSingleHead(p);
    expect(p.canonicals[0]).toBe(`${ORIGIN}/p/alpha/`);
    expect(p.head).toContain(`<meta property="og:url" content="${ORIGIN}/p/alpha/" />`);
    expect(p.head).toContain(`<meta property="og:image" content="${ORIGIN}/og/alpha.png" />`);
    expect(p.ld[0]["@type"]).toBe("SoftwareSourceCode");
    expect(p.ld[0].name).toBe("Alpha");
    expect(p.ld[0].url).toBe(`${ORIGIN}/p/alpha/`);
    expect(p.ld[0].codeRepository).toBe("https://github.com/abgnydn/alpha");
    expect(p.head).not.toContain("Markdown editor that stays on your machine");
  });

  it("privacy and terms carry one canonical each and WebPage JSON-LD", () => {
    for (const [key, route] of [["privacy", "privacy"], ["terms", "terms"]]) {
      const p = pages[key];
      expectSingleHead(p);
      expect(p.canonicals[0]).toBe(`${ORIGIN}/${route}/`);
      expect(p.head).toContain(`<meta property="og:url" content="${ORIGIN}/${route}/" />`);
      expect(p.ld[0]["@type"]).toBe("WebPage");
      expect(p.ld[0].url).toBe(`${ORIGIN}/${route}/`);
      expect(p.head).not.toContain("Markdown editor that stays on your machine");
    }
  });

  it("docs getting-started page has one self-referencing canonical and WebPage JSON-LD", () => {
    const p = pages.docs;
    expectSingleHead(p);
    expect(p.canonicals[0]).toBe(`${ORIGIN}/docs/`);
    expect(p.head).toContain(`<meta property="og:url" content="${ORIGIN}/docs/" />`);
    expect(p.head).toContain("Getting started");
    expect(p.head).toContain("Mermaid");
    expect(p.ld[0]["@type"]).toBe("WebPage");
    expect(p.ld[0].url).toBe(`${ORIGIN}/docs/`);
    expect(p.head).not.toContain("Markdown editor that stays on your machine");
    // Crawlable static body (not head-only SPA shell)
    expect(p.html).toContain("Getting started with MarkView");
    expect(p.html).toContain("Try it now");
    expect(p.html).toContain("GitHub import");
    expect(p.html).toContain("Mermaid diagrams");
    expect(p.html).toContain("KaTeX math");
    expect(p.html).toContain("Privacy and offline use");
    expect(p.html).toContain("Need the source or want to contribute?");
    expect(p.html).toContain("View source");
    expect(p.html).not.toContain('<div id="root"></div>');
    // Theme-aware snapshot styling (no undefined/low-contrast eyebrow token)
    expect(p.html).toContain("color:var(--zen-fg-soft,#a1a1aa);font-size:13px");
    expect(p.html).not.toContain("var(--zen-fg-muted");
    expect(p.html).not.toContain("var(--zen-fg-strong");
  });

  it("docs static snapshot keeps parity with key Docs route claims", () => {
    const docsRoute = fs.readFileSync(path.join(webRoot, "src/routes/Docs.tsx"), "utf8");
    const docsPrerender = fs.readFileSync(path.join(scriptsDir, "prerender-docs.mjs"), "utf8");
    const required = [
      "Getting started with MarkView",
      "GitHub import",
      "Mermaid diagrams",
      "KaTeX math",
      "Privacy and offline use",
      "Start from a template",
      "Meeting notes",
      "RFC",
      "Research note",
      "Daily journal",
      "Need the source or want to contribute?",
      "open issues",
      "good first issue",
      "View source",
      "Open editor",
    ];
    for (const text of required) {
      expect(docsRoute, `Docs.tsx missing: ${text}`).toContain(text);
      expect(docsPrerender, `prerender-docs.mjs missing: ${text}`).toContain(text);
    }
  });

  it("sitemap uses the same trailing-slash URLs as the canonical tags", () => {
    const locs = [...pages.sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
    expect(locs.sort()).toEqual(
      [
        `${ORIGIN}/`,
        `${ORIGIN}/docs/`,
        `${ORIGIN}/privacy/`,
        `${ORIGIN}/terms/`,
        `${ORIGIN}/projects/`,
        `${ORIGIN}/p/alpha/`,
        `${ORIGIN}/p/beta/`,
      ].sort(),
    );
  });
});
