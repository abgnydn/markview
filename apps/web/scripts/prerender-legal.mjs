// SPDX-License-Identifier: Apache-2.0
//
// Give /privacy, /terms, and /docs their own crawlable head metadata.
//
// The SPA client-routes these pages, so a crawler hitting them used to get
// the homepage shell with the homepage title. This copies the built
// index.html and REWRITES the page-specific head fields in place (one
// canonical, matching OG/Twitter cards, page-appropriate JSON-LD). The body
// still hydrates client-side; the head is what crawlers and unfurls read.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyPageHead, ORIGIN } from "./seo-head.mjs";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = process.env.MARKVIEW_OUT_DIR ? path.resolve(process.env.MARKVIEW_OUT_DIR) : path.join(webRoot, "out");

const PAGES = [
  {
    route: "privacy",
    title: "Privacy Policy — MarkView",
    description:
      "MarkView is local-first by architecture: documents live in your browser, no accounts, no telemetry. The policy explains exactly which optional features talk to a network and why.",
  },
  {
    route: "terms",
    title: "Terms of Service — MarkView",
    description:
      "Terms of service for MarkView, the open-source local-first markdown editor (Apache-2.0).",
  },
  {
    route: "docs",
    title: "Getting started — MarkView",
    description:
      "Learn how to use MarkView: open local Markdown files, import from GitHub, render Mermaid and math, export to PDF and more, and understand local-first privacy boundaries.",
  },
];

const shell = readFileSync(path.join(outDir, "index.html"), "utf8");

for (const page of PAGES) {
  // Directory-index pages are served with a trailing slash on Cloudflare Pages.
  const canonical = `${ORIGIN}/${page.route}/`;
  const html = applyPageHead(shell, {
    title: page.title,
    description: page.description,
    canonical,
    ogType: "website",
    ogImage: `${ORIGIN}/og-image.png`,
    robots: "index, follow",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: page.title,
      description: page.description,
      url: canonical,
      isPartOf: { "@type": "WebSite", name: "MarkView", url: `${ORIGIN}/` },
    },
  });

  const dir = path.join(outDir, page.route);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "index.html"), html);
  console.log(`✓ Prerendered head: /${page.route}`);
}
