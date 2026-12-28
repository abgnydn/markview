// SPDX-License-Identifier: Apache-2.0
//
// Give /docs its own crawlable head metadata AND a static body snapshot.
//
// /docs is a getting-started page. JS-enabled visitors hydrate the React
// Docs route on top; no-JS crawlers/readers get the static body below.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyPageHead, ORIGIN } from "./seo-head.mjs";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = process.env.MARKVIEW_OUT_DIR ? path.resolve(process.env.MARKVIEW_OUT_DIR) : path.join(webRoot, "out");

const canonical = `${ORIGIN}/docs/`;
const page = {
  title: "Getting started — MarkView",
  description:
    "Learn how to use MarkView: open local Markdown files, import from GitHub, render Mermaid and math, export to PDF and more, and understand local-first privacy boundaries.",
};

const staticBody = `
<main style="padding:40px 20px 80px;max-width:860px;margin:0 auto;width:100%;color:var(--zen-fg,#e4e4e7);font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <p style="color:var(--zen-fg-soft,#a1a1aa);font-size:13px;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:12px;">Documentation</p>
  <h1 style="font-size:2.5rem;line-height:1.1;margin:0 0 16px;color:var(--zen-fg,#fafafa);">Getting started with MarkView</h1>
  <p style="color:var(--zen-fg-soft,#a1a1aa);font-size:17px;line-height:1.75;margin-bottom:40px;max-width:720px;">MarkView is a local-first markdown editor and viewer. Your notes live in your browser by default. You can open it, write, import a repo, render diagrams, and export — without creating an account.</p>

  <h2 style="font-size:1.35rem;margin:32px 0 12px;color:var(--zen-fg,#fafafa);">1. Try it now</h2>
  <p style="color:var(--zen-fg-soft,#a1a1aa);line-height:1.8;margin:0 0 12px;">Open <a href="/" style="color:var(--zen-fg,#e4e4e7);text-decoration:underline;text-decoration-color:var(--zen-accent,#a5b4fc);">the editor</a> in your browser. On first launch MarkView creates a local sample workspace so you can see real Markdown, code, math, tables, callouts, diagrams, and media right away. Your documents are stored locally in your browser (IndexedDB).</p>
  <p style="color:var(--zen-fg-soft,#a1a1aa);line-height:1.8;margin:0 0 12px;">You can also install the desktop app for macOS, Windows, or Linux from the <a href="https://github.com/abgnydn/markview/releases/latest" style="color:var(--zen-fg,#e4e4e7);text-decoration:underline;text-decoration-color:var(--zen-accent,#a5b4fc);">releases page</a>. The desktop app works with local files on your machine.</p>

  <h2 style="font-size:1.35rem;margin:32px 0 12px;color:var(--zen-fg,#fafafa);">2. Create or open notes</h2>
  <ul style="color:var(--zen-fg-soft,#a1a1aa);line-height:2;padding-left:20px;margin:0 0 12px;">
    <li><strong>New workspace:</strong> use <em>Open editor</em> and create or open files in the workspace.</li>
    <li><strong>Drag and drop:</strong> drop <code>.md</code> or <code>.markdown</code> files (or a folder) onto the landing page or editor to open them.</li>
    <li><strong>Paste / write:</strong> edit directly in the CodeMirror editor, with split preview and focus mode.</li>
    <li><strong>GitHub import:</strong> paste a public GitHub repository URL on the landing page to import its Markdown files.</li>
  </ul>

  <h2 style="font-size:1.35rem;margin:32px 0 12px;color:var(--zen-fg,#fafafa);">3. What Markdown features are supported</h2>
  <p style="color:var(--zen-fg-soft,#a1a1aa);line-height:1.8;margin:0 0 12px;">MarkView renders GitHub-flavored Markdown locally, including:</p>
  <ul style="color:var(--zen-fg-soft,#a1a1aa);line-height:2;padding-left:20px;margin:0 0 12px;">
    <li>Headings, lists, tasks, tables, footnotes, alerts, and blockquotes</li>
    <li>Syntax-highlighted code blocks (Shiki)</li>
    <li>Mermaid diagrams (<code>\`\`\`mermaid</code>)</li>
    <li>KaTeX math (<code>$...$</code> and <code>$$...$$</code>)</li>
    <li>Images, links, frontmatter, and embedded media blocks</li>
  </ul>

  <h2 style="font-size:1.35rem;margin:32px 0 12px;color:var(--zen-fg,#fafafa);">4. Export and share</h2>
  <p style="color:var(--zen-fg-soft,#a1a1aa);line-height:1.8;margin:0 0 12px;">You can export documents to formats such as PDF, Word, PowerPoint, PNG, SVG, HTML, Markdown, RST, and AsciiDoc. Export runs locally in the app.</p>
  <p style="color:var(--zen-fg-soft,#a1a1aa);line-height:1.8;margin:0 0 12px;">Sharing is optional. MarkView supports explicit live collaboration links (peer-to-peer over WebRTC) and explicit public share links. Only when you use those features does the relevant data leave your browser. See the <a href="/privacy/" style="color:var(--zen-fg,#e4e4e7);text-decoration:underline;text-decoration-color:var(--zen-accent,#a5b4fc);">Privacy Policy</a> for the exact network boundaries.</p>

  <h2 style="font-size:1.35rem;margin:32px 0 12px;color:var(--zen-fg,#fafafa);">5. Privacy and offline use</h2>
  <ul style="color:var(--zen-fg-soft,#a1a1aa);line-height:2;padding-left:20px;margin:0 0 12px;">
    <li><strong>Local-first:</strong> documents and workspace state are stored in your browser.</li>
    <li><strong>No accounts:</strong> MarkView does not require sign-in. The website may use cookie-free aggregate Cloudflare analytics; document content is not collected for ads.</li>
    <li><strong>Optional network features:</strong> GitHub import fetches from GitHub; live collaboration uses WebRTC signaling; public share links upload the shared content you choose; optional local AI features download models after opt-in.</li>
    <li><strong>Offline:</strong> the editor works offline after the app is loaded; optional network features need network access when you use them.</li>
  </ul>

  <h2 style="font-size:1.35rem;margin:32px 0 12px;color:var(--zen-fg,#fafafa);">6. Useful shortcuts</h2>
  <ul style="color:var(--zen-fg-soft,#a1a1aa);line-height:2;padding-left:20px;margin:0 0 12px;">
    <li><kbd>⌘K</kbd> / <kbd>Ctrl+K</kbd> — search</li>
    <li><kbd>⌘P</kbd> / <kbd>Ctrl+P</kbd> — command palette</li>
    <li><kbd>E</kbd> — toggle edit mode</li>
    <li><kbd>P</kbd> — presentation mode</li>
  </ul>

  <h2 style="font-size:1.35rem;margin:32px 0 12px;color:var(--zen-fg,#fafafa);">7. Start from a template</h2>
  <p style="color:var(--zen-fg-soft,#a1a1aa);line-height:1.8;margin:0 0 12px;">Copy one of these starters into a new note:</p>
  <h3 style="margin:16px 0 8px;color:var(--zen-fg,#fafafa);">Meeting notes</h3>
  <pre style="white-space:pre-wrap;background:var(--zen-fg-ghost,#18181b);border:1px solid var(--zen-fg-ghost,#3f3f46);padding:12px;border-radius:8px;color:var(--zen-fg,#d4d4d8);overflow:auto;"># Meeting notes — &lt;topic&gt;
Date: YYYY-MM-DD
Attendees:

## Agenda
- 

## Notes
- 

## Decisions
- 

## Action items
- [ ] Owner — task</pre>
  <h3 style="margin:16px 0 8px;color:var(--zen-fg,#fafafa);">RFC</h3>
  <pre style="white-space:pre-wrap;background:var(--zen-fg-ghost,#18181b);border:1px solid var(--zen-fg-ghost,#3f3f46);padding:12px;border-radius:8px;color:var(--zen-fg,#d4d4d8);overflow:auto;"># RFC: &lt;title&gt;
Status: Draft
Owner:

## Problem
## Proposal
## Alternatives
## Risks
## Rollout / verification</pre>
  <h3 style="margin:16px 0 8px;color:var(--zen-fg,#fafafa);">Research note</h3>
  <pre style="white-space:pre-wrap;background:var(--zen-fg-ghost,#18181b);border:1px solid var(--zen-fg-ghost,#3f3f46);padding:12px;border-radius:8px;color:var(--zen-fg,#d4d4d8);overflow:auto;"># Research: &lt;question&gt;
## Context
## Sources
## Findings
## Open questions
## Next step</pre>
  <h3 style="margin:16px 0 8px;color:var(--zen-fg,#fafafa);">Daily journal</h3>
  <pre style="white-space:pre-wrap;background:var(--zen-fg-ghost,#18181b);border:1px solid var(--zen-fg-ghost,#3f3f46);padding:12px;border-radius:8px;color:var(--zen-fg,#d4d4d8);overflow:auto;"># Journal — YYYY-MM-DD
## What I did
## What I learned
## What’s next</pre>

  <h2 style="font-size:1.35rem;margin:32px 0 12px;color:var(--zen-fg,#fafafa);">8. Need the source or want to contribute?</h2>
  <p style="color:var(--zen-fg-soft,#a1a1aa);line-height:1.8;margin:0 0 12px;">MarkView is open source (Apache-2.0). Read the source, report issues, or contribute on <a href="https://github.com/abgnydn/markview" style="color:var(--zen-fg,#e4e4e7);text-decoration:underline;text-decoration-color:var(--zen-accent,#a5b4fc);">GitHub</a>. Good starting points: <a href="https://github.com/abgnydn/markview/issues" style="color:var(--zen-fg,#e4e4e7);text-decoration:underline;text-decoration-color:var(--zen-accent,#a5b4fc);">open issues</a> (look for <code>good first issue</code> / <code>help wanted</code> labels) and the <a href="https://github.com/abgnydn/markview/blob/main/CONTRIBUTING.md" style="color:var(--zen-fg,#e4e4e7);text-decoration:underline;text-decoration-color:var(--zen-accent,#a5b4fc);">contributing guide</a>.</p>

  <div style="margin-top:32px;display:flex;gap:12px;flex-wrap:wrap;">
    <a href="/" style="display:inline-flex;align-items:center;justify-content:center;padding:10px 18px;border-radius:8px;background:var(--zen-fg,#e5e7eb);color:var(--zen-bg-deep,#111827);text-decoration:none;font-weight:600;font-size:14px;">Open editor</a>
    <a href="https://github.com/abgnydn/markview" style="display:inline-flex;align-items:center;justify-content:center;padding:10px 18px;border-radius:8px;border:1px solid var(--zen-fg-faint,#3f3f46);color:var(--zen-fg,#e4e4e7);text-decoration:none;font-weight:500;font-size:14px;">View source</a>
  </div>
</main>`;

const shell = readFileSync(path.join(outDir, "index.html"), "utf8");
const withHead = applyPageHead(shell, {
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
const rootMarker = '<div id="root"></div>';
if (!withHead.includes(rootMarker)) {
  throw new Error("prerender-docs: expected root marker in template");
}
const html = withHead.replace(rootMarker, `<div id="root">${staticBody}</div>`);

const dir = path.join(outDir, "docs");
mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, "index.html"), html);
console.log(`✓ Prerendered docs with static body: /docs (${(Buffer.byteLength(html, "utf8") / 1024).toFixed(1)} KB)`);
