// SPDX-License-Identifier: Apache-2.0

import { Link } from "react-router-dom";
import { Github } from "@/components/ui/brand-icons";
import { useMarketingBeacon } from "@/lib/analytics";
import { usePageTitle } from "@/hooks/use-page-title";

const TRY_URL = "/";

export default function DocsPage() {
  useMarketingBeacon();
  usePageTitle("Getting started — MarkView");

  return (
    <div className="landing">
      <nav className="landing-navbar">
        <div className="landing-navbar-inner">
          <Link to="/" className="landing-navbar-brand" style={{ textDecoration: "none" }}>
            <img src="/icon-192.png" alt="MarkView" className="landing-navbar-logo" />
            <span className="landing-navbar-name">MarkView</span>
          </Link>
          <div className="landing-navbar-links">
            <Link to={TRY_URL} className="landing-navbar-github" style={{ textDecoration: "none" }}>Open editor</Link>
            <a
              href="https://github.com/abgnydn/markview"
              target="_blank"
              rel="noopener noreferrer"
              className="landing-navbar-github"
            >
              <Github size={16} />
              <span>GitHub</span>
            </a>
          </div>
        </div>
      </nav>

      <div style={{ height: 64 }} />

      <main style={{ padding: "40px 20px 80px", maxWidth: 860, margin: "0 auto", width: "100%" }}>
        <p style={{ color: "#71717a", fontSize: 13, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 12 }}>
          Documentation
        </p>
        <h1 className="landing-section-title" style={{ fontSize: "2.5rem", marginBottom: 16 }}>
          Getting started with MarkView
        </h1>
        <p style={{ color: "#a1a1aa", fontSize: 17, lineHeight: 1.75, marginBottom: 40, maxWidth: 720 }}>
          MarkView is a local-first markdown editor and viewer. Your notes live in your
          browser by default. You can open it, write, import a repo, render diagrams, and
          export — without creating an account.
        </p>

        <div className="landing-legal-content">
          <h2>1. Try it now</h2>
          <p>
            Open <Link to={TRY_URL} style={{ color: "#a5b4fc" }}>the editor</Link> in your
            browser. On first launch MarkView creates a local sample workspace so you can see
            real Markdown, code, math, tables, callouts, diagrams, and media right away.
            Your documents are stored locally in your browser (IndexedDB).
          </p>
          <p>
            You can also install the desktop app for macOS, Windows, or Linux from the{" "}
            <a href="https://github.com/abgnydn/markview/releases/latest" target="_blank" rel="noopener noreferrer" style={{ color: "#a5b4fc" }}>
              releases page
            </a>
            . The desktop app works with local files on your machine.
          </p>

          <h2>2. Create or open notes</h2>
          <ul style={{ color: "#a1a1aa", lineHeight: 2, paddingLeft: 20 }}>
            <li><strong>New workspace:</strong> use <em>Open editor</em> and create or open files in the workspace.</li>
            <li><strong>Drag and drop:</strong> drop <code>.md</code> or <code>.markdown</code> files (or a folder) onto the landing page or editor to open them.</li>
            <li><strong>Paste / write:</strong> edit directly in the CodeMirror editor, with split preview and focus mode.</li>
            <li><strong>GitHub import:</strong> paste a public GitHub repository URL on the landing page to import its Markdown files.</li>
          </ul>

          <h2>3. What Markdown features are supported</h2>
          <p>MarkView renders GitHub-flavored Markdown locally, including:</p>
          <ul style={{ color: "#a1a1aa", lineHeight: 2, paddingLeft: 20 }}>
            <li>Headings, lists, tasks, tables, footnotes, alerts, and blockquotes</li>
            <li>Syntax-highlighted code blocks (Shiki)</li>
            <li>Mermaid diagrams (<code>```mermaid</code>)</li>
            <li>KaTeX math (<code>$...$</code> and <code>$$...$$</code>)</li>
            <li>Images, links, frontmatter, and embedded media blocks</li>
          </ul>

          <h2>4. Export and share</h2>
          <p>
            You can export documents to formats such as PDF, Word, PowerPoint, PNG, SVG,
            HTML, Markdown, RST, and AsciiDoc. Export runs locally in the app.
          </p>
          <p>
            Sharing is optional. MarkView supports explicit live collaboration links
            (peer-to-peer over WebRTC) and explicit public share links. Only when you use
            those features does the relevant data leave your browser. See the{" "}
            <Link to="/privacy" style={{ color: "#a5b4fc" }}>Privacy Policy</Link> for the
            exact network boundaries.
          </p>

          <h2>5. Privacy and offline use</h2>
          <ul style={{ color: "#a1a1aa", lineHeight: 2, paddingLeft: 20 }}>
            <li><strong>Local-first:</strong> documents and workspace state are stored in your browser.</li>
            <li><strong>No accounts:</strong> MarkView does not require sign-in. The website may use cookie-free aggregate Cloudflare analytics; document content is not collected for ads.</li>
            <li><strong>Optional network features:</strong> GitHub import fetches from GitHub; live collaboration uses WebRTC signaling; public share links upload the shared content you choose; optional local AI features download models after opt-in.</li>
            <li><strong>Offline:</strong> the editor works offline after the app is loaded; optional network features need network access when you use them.</li>
          </ul>

          <h2>6. Useful shortcuts</h2>
          <ul style={{ color: "#a1a1aa", lineHeight: 2, paddingLeft: 20 }}>
            <li><kbd>⌘K</kbd> / <kbd>Ctrl+K</kbd> — search</li>
            <li><kbd>⌘P</kbd> / <kbd>Ctrl+P</kbd> — command palette</li>
            <li><kbd>E</kbd> — toggle edit mode</li>
            <li><kbd>P</kbd> — presentation mode</li>
          </ul>

          <h2>7. Start from a template</h2>
          <p>Copy one of these starters into a new note:</p>
          <h3 style={{ color: "#e4e4e7", marginTop: 16 }}>Meeting notes</h3>
          <pre style={{ whiteSpace: "pre-wrap", background: "#18181b", padding: 12, borderRadius: 8, color: "#d4d4d8" }}>{`# Meeting notes — <topic>
Date: YYYY-MM-DD
Attendees:

## Agenda
- 

## Notes
- 

## Decisions
- 

## Action items
- [ ] Owner — task`}</pre>
          <h3 style={{ color: "#e4e4e7", marginTop: 16 }}>RFC</h3>
          <pre style={{ whiteSpace: "pre-wrap", background: "#18181b", padding: 12, borderRadius: 8, color: "#d4d4d8" }}>{`# RFC: <title>
Status: Draft
Owner:

## Problem
## Proposal
## Alternatives
## Risks
## Rollout / verification`}</pre>
          <h3 style={{ color: "#e4e4e7", marginTop: 16 }}>Research note</h3>
          <pre style={{ whiteSpace: "pre-wrap", background: "#18181b", padding: 12, borderRadius: 8, color: "#d4d4d8" }}>{`# Research: <question>
## Context
## Sources
## Findings
## Open questions
## Next step`}</pre>
          <h3 style={{ color: "#e4e4e7", marginTop: 16 }}>Daily journal</h3>
          <pre style={{ whiteSpace: "pre-wrap", background: "#18181b", padding: 12, borderRadius: 8, color: "#d4d4d8" }}>{`# Journal — YYYY-MM-DD
## What I did
## What I learned
## What’s next`}</pre>

          <h2>8. Need the source or want to contribute?</h2>
          <p>
            MarkView is open source (Apache-2.0). Read the source, report issues, or contribute on{" "}
            <a href="https://github.com/abgnydn/markview" target="_blank" rel="noopener noreferrer" style={{ color: "#a5b4fc" }}>
              GitHub
            </a>. Good starting points:{" "}
            <a href="https://github.com/abgnydn/markview/issues" target="_blank" rel="noopener noreferrer" style={{ color: "#a5b4fc" }}>
              open issues
            </a>{" "}(look for <code>good first issue</code> / <code>help wanted</code> labels) and the{" "}
            <a href="https://github.com/abgnydn/markview/blob/main/CONTRIBUTING.md" target="_blank" rel="noopener noreferrer" style={{ color: "#a5b4fc" }}>
              contributing guide
            </a>.
          </p>

          <div style={{ marginTop: 40, display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Link
              to={TRY_URL}
              style={{
                display: "inline-flex", alignItems: "center", justifyContent: "center",
                padding: "10px 18px", borderRadius: 8, background: "#e5e7eb", color: "#111827",
                textDecoration: "none", fontWeight: 600, fontSize: 14,
              }}
            >
              Open editor
            </Link>
            <a
              href="https://github.com/abgnydn/markview"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "inline-flex", alignItems: "center", justifyContent: "center",
                padding: "10px 18px", borderRadius: 8, border: "1px solid #3f3f46", color: "#e4e4e7",
                textDecoration: "none", fontWeight: 500, fontSize: 14,
              }}
            >
              View source
            </a>
          </div>
        </div>
      </main>

      <footer className="landing-footer">
        <p><strong>MarkView</strong> — Local-first markdown editor</p>
        <p className="landing-footer-links">
          <Link to="/docs">Docs</Link>
          <span>·</span>
          <Link to="/privacy">Privacy</Link>
          <span>·</span>
          <Link to="/terms">Terms</Link>
          <span>·</span>
          <a href="https://github.com/abgnydn/markview" target="_blank" rel="noopener noreferrer">GitHub</a>
        </p>
      </footer>
    </div>
  );
}
