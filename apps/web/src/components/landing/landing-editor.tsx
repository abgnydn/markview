// SPDX-License-Identifier: Apache-2.0

/**
 * LandingEditor — markdown-editor-focused hero for `markview.ai`.
 *
 * Shown at `/` when no workspace exists yet. Clicking "Open editor"
 * seeds a demo workspace and renders the ViewerPage in place. The
 * surface uses the same zen palette + typography as the reader so the
 * landing reads as a single chapter in the same book.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { GitHubImport } from '@/components/workspace/github-import';
import { useMarketingBeacon } from '@/lib/analytics';
import {
  ASSET_MAC_ARM,
  ASSET_MAC_X64,
  DL,
  pickDownload,
  resolveDownload,
  type DownloadTarget,
} from '@/lib/desktop-download';
import './landing-editor.css';

interface LandingEditorProps {
  onStart: () => void;
  onImportGithub: (files: { filename: string; content: string }[], repoName: string) => void;
  onDropFiles: (files: { filename: string; content: string }[]) => void;
}

// Feature cards — each one a small magazine column with a mono caps label
// and a serif paragraph.
export const FEATURES: Array<{ label: string; title: string; body: string }> = [
  {
    label: 'Render',
    title: 'GitHub-flavored, fast',
    body: 'Mermaid, KaTeX, Shiki for 140+ languages, tables, alerts, footnotes — plus live blocks: charts, tabs, timelines, CSV tables, maps, embeds. Rendered locally, instantly.',
  },
  {
    label: 'Workspace',
    title: 'Files-first, never tabs',
    body: 'Multi-file workspaces, nested trees, drag-and-drop, GitHub repo import. IndexedDB-persistent.',
  },
  {
    label: 'Edit',
    title: 'Focus-paragraph mode',
    body: 'CodeMirror 6 with a serif body, a violet caret, and everything but the line you\'re on dimmed.',
  },
  {
    label: 'Export',
    title: 'Out into the world',
    body: 'PDF, Word, PowerPoint, PNG, SVG, HTML, RST, AsciiDoc, static site. Print, share, embed.',
  },
  {
    label: 'Collab',
    title: 'One link, edit together live',
    body: 'Share a live link over WebRTC — guests join and edit together in real time. Document data syncs peer-to-peer; a signaling worker only helps peers connect. No account.',
  },
  {
    label: 'AI',
    title: 'Ask your notes, on-device',
    body: 'Semantic search, related notes, and workspace chat with citations all run fully in your browser — MiniLM for retrieval, SmolLM2 for answers. No API keys, no accounts, nothing uploaded.',
  },
  {
    label: 'Privacy',
    title: 'Stays on your machine',
    body: 'No accounts. Documents live in your browser by default. Optional features use the network only when you choose: live peer collaboration, public share links, GitHub import, or on-device AI model downloads. The website uses cookie-free aggregate Cloudflare analytics; see Privacy for details.',
  },
];

export function LandingEditor({ onStart, onImportGithub, onDropFiles }: LandingEditorProps) {
  useMarketingBeacon();
  const start = useCallback(() => onStart(), [onStart]);
  const initialDownload = useMemo(() => pickDownload(), []);
  const [download, setDownload] = useState<DownloadTarget>(initialDownload);
  // Chromium exposes the real CPU architecture via UA-CH; resolve it so an
  // Intel Mac gets the x64 build while Apple Silicon (and browsers without
  // UA-CH) get the Apple Silicon build plus an explicit Intel link.
  useEffect(() => {
    let cancelled = false;
    void resolveDownload().then((resolved) => {
      if (!cancelled) setDownload(resolved);
    });
    return () => { cancelled = true; };
  }, []);

  // The hero promises "drag-drop a .md to start" — honor it right here on
  // the landing, mirroring the viewer's drop handling. dragCounter tracks
  // enter/leave pairs so child elements don't flicker the overlay off.
  const [isDragging, setIsDragging] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const dragCounter = useRef(0);
  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current = 0;
    setIsDragging(false);
    // The hero promises "Drop a folder" — honor it. dataTransfer.files
    // exposes a directory as a single extension-less File, so folders
    // must be walked via webkitGetAsEntry (supported by every browser
    // that runs MarkView).
    const isMd = (name: string) => /\.(md|markdown)$/i.test(name);
    const collected: { filename: string; content: string }[] = [];
    const readEntry = (entry: FileSystemEntry, prefix: string): Promise<void> =>
      new Promise((resolve) => {
        if (entry.isFile && isMd(entry.name)) {
          (entry as FileSystemFileEntry).file(
            (f) => void f.text().then((content) => {
              collected.push({ filename: `${prefix}${entry.name}`, content });
              resolve();
            }, () => resolve()),
            () => resolve(),
          );
        } else if (entry.isDirectory) {
          const reader = (entry as FileSystemDirectoryEntry).createReader();
          const readAll = () => reader.readEntries((entries) => {
            if (entries.length === 0) return resolve();
            void Promise.all(entries.map((child) => readEntry(child, `${prefix}${entry.name}/`)))
              .then(readAll); // readEntries returns batches of ≤100
          }, () => resolve());
          readAll();
        } else {
          resolve();
        }
      });

    const items = Array.from(e.dataTransfer.items ?? []);
    const entries = items
      .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
      .filter((entry): entry is FileSystemEntry => entry != null);
    if (entries.length > 0) {
      await Promise.all(entries.map((entry) => readEntry(entry, '')));
    } else {
      const dropped = Array.from(e.dataTransfer.files).filter((f) => isMd(f.name));
      for (const f of dropped) collected.push({ filename: f.name, content: await f.text() });
    }

    if (collected.length === 0) {
      // Tell the user why nothing happened instead of silently ignoring.
      setDropError('No markdown files (.md, .markdown) found in the drop.');
      window.setTimeout(() => setDropError(null), 3000);
      return;
    }
    onDropFiles(collected);
  }, [onDropFiles]);

  return (
    <div
      className={`ed-landing${isDragging ? ' is-dragover' : ''}`}
      onDragOver={(e) => e.preventDefault()}
      onDragEnter={(e) => { e.preventDefault(); dragCounter.current++; setIsDragging(true); }}
      onDragLeave={() => { dragCounter.current--; if (dragCounter.current <= 0) { dragCounter.current = 0; setIsDragging(false); } }}
      onDrop={(e) => void handleDrop(e)}
    >
      {isDragging && (
        <div className="ed-drop-overlay" aria-hidden>
          <div className="ed-drop-overlay-card">Drop your <code>.md</code> — it opens right here</div>
        </div>
      )}
      {dropError && (
        <div className="ed-drop-overlay" role="alert" style={{ background: 'transparent', backdropFilter: 'none', alignItems: 'flex-end', paddingBottom: 48 }}>
          <div className="ed-drop-overlay-card" style={{ borderStyle: 'solid', borderColor: '#ff5f57' }}>{dropError}</div>
        </div>
      )}
      <header className="ed-nav">
        <div className="ed-nav-brand">
          <span className="ed-nav-mark" aria-hidden="true">
            <span className="ed-nav-mark-m">M</span>
          </span>
          <span className="ed-nav-name">Markview</span>
        </div>
        <nav className="ed-nav-links">
          <Link to="/docs" className="ed-nav-link ed-nav-link--docs">Docs</Link>
          <a
            href="https://github.com/abgnydn/markview"
            target="_blank"
            rel="noopener noreferrer"
            className="ed-nav-link ed-nav-link--github"
          >
            GitHub
          </a>
          <button onClick={start} className="ed-nav-cta">Open editor</button>
        </nav>
      </header>

      <main className="ed-hero">
        <div className="ed-hero-eyebrow">
          <span className="ed-hero-eyebrow-dot" />
          markdown, reconsidered
          <span className="ed-hero-eyebrow-dot" />
        </div>
        <h1 className="ed-hero-title">
          A markdown editor that <em className="ed-hero-accent">stays on your machine</em>.
        </h1>
        <p className="ed-hero-sub">
          Drag a file in. Drop a folder. Paste a GitHub repo URL. Markview renders, edits,
          searches, diffs, presents, and exports — local-first in your browser. No accounts.
          Optional features use the network only when you choose: GitHub import, live peer
          collaboration, a public share link, or on-device AI model downloads. The website
          uses cookie-free aggregate analytics.
        </p>
        <div className="ed-hero-cta-row">
          <button onClick={start} className="ed-cta-primary">Open editor →</button>
          <a
            href={download.href}
            target="_blank"
            rel="noopener noreferrer"
            className="ed-cta-secondary"
            title={download.tooltip || 'Latest release on GitHub'}
          >
            {download.label}
          </a>
        </div>
        {download.os === 'mac' && (
          <p className="ed-download-alt">
            {download.macArch === 'x64' ? (
              <>
                On Apple Silicon?{' '}
                <a href={DL(ASSET_MAC_ARM)} target="_blank" rel="noopener noreferrer">
                  Download the Apple Silicon build
                </a>
              </>
            ) : (
              <>
                On an Intel Mac?{' '}
                <a href={DL(ASSET_MAC_X64)} target="_blank" rel="noopener noreferrer">
                  Download the Intel build
                </a>
              </>
            )}
          </p>
        )}
        <p className="ed-hero-trust">No account · Local-first in your browser · Sample workspace on first launch</p>
        {/* The desktop builds are not code-signed (no Apple Developer
            account), so macOS blocks the first launch outright — and since
            macOS 15 the old right-click → Open bypass is gone. Without this
            note the download is a dead end. Windows SmartScreen shows the
            equivalent "unrecognized app" prompt. */}
        {download.os === 'mac' && (
          <details className="ed-install-note">
            <summary>macOS says it “can’t verify” the app — what to do</summary>
            <p>
              MarkView is open source and unsigned (an Apple Developer ID costs $99/yr,
              which this project doesn’t have yet), so macOS blocks it on first launch.
            </p>
            <p>
              <strong>Easiest fix — install with Homebrew instead:</strong><br />
              <code>brew install --cask abgnydn/tap/markview</code><br />
              The app lands in Applications and opens normally.
            </p>
            <p>
              Already downloaded the .dmg? Open it via <strong>System Settings → Privacy
              &amp; Security</strong>, scroll to <strong>Security</strong>, then click{' '}
              <strong>Open Anyway</strong> — or run{' '}
              <code>xattr -dr com.apple.quarantine /Applications/MarkView.app</code>
            </p>
            <p>
              Rather not? The <a href="/">web app</a> is the same editor and needs no install.
            </p>
          </details>
        )}
        {download.os === 'windows' && (
          <details className="ed-install-note">
            <summary>Windows SmartScreen warning — what to do</summary>
            <p>
              The installer is unsigned, so SmartScreen shows “Windows protected your PC”.
              Click <strong>More info</strong> → <strong>Run anyway</strong>. Or use the{' '}
              <a href="/">web app</a>, which needs no install.
            </p>
          </details>
        )}

        <div className="ed-hero-meta">
          <kbd>⌘K</kbd> search · <kbd>⌘P</kbd> palette · <kbd>E</kbd> edit · <kbd>P</kbd> present · drag-drop a <code>.md</code> to start
        </div>

        <div className="ed-github-import">
          <div className="ed-github-import-label">
            Or import a GitHub repo
          </div>
          <GitHubImport onFilesLoaded={onImportGithub} />
        </div>
      </main>

      <div className="ed-rule" aria-hidden="true">· · ·</div>

      <section className="ed-features">
        {FEATURES.map((f) => (
          <article key={f.title} className="ed-feature">
            <div className="ed-feature-label">{f.label}</div>
            <h3 className="ed-feature-title">{f.title}</h3>
            <p className="ed-feature-body">{f.body}</p>
          </article>
        ))}
      </section>

      <div className="ed-rule" aria-hidden="true">· · ·</div>

      <blockquote className="ed-pullquote">
        A good editor disappears. So does this one.
      </blockquote>

      <footer className="ed-foot">
        <div className="ed-foot-row">
          <span className="ed-foot-mark">markview · 2026</span>
          <span className="ed-foot-sep">·</span>
          <Link to="/docs" className="ed-foot-link">Docs</Link>
          <span className="ed-foot-sep">·</span>
          <Link to="/privacy" className="ed-foot-link">Privacy</Link>
          <span className="ed-foot-sep">·</span>
          <Link to="/terms" className="ed-foot-link">Terms</Link>
          <span className="ed-foot-sep">·</span>
          <a
            href="https://github.com/abgnydn/markview"
            target="_blank"
            rel="noopener noreferrer"
            className="ed-foot-link"
          >
            Apache-2.0 on GitHub
          </a>
          <span className="ed-foot-sep">·</span>
          <a
            href="https://github.com/abgnydn/markview/releases"
            target="_blank"
            rel="noopener noreferrer"
            className="ed-foot-link"
          >
            Changelog
          </a>
        </div>
        <div className="ed-foot-credit">
          <span className="ed-foot-credit-by">By</span>
          <a
            href="https://barisgunaydin.com"
            target="_blank"
            rel="noopener noreferrer"
            className="ed-foot-credit-name"
          >
            Ahmet Baris Gunaydin
          </a>
          <span className="ed-foot-sep">·</span>
          <a
            href="https://barisgunaydin.com"
            target="_blank"
            rel="noopener noreferrer"
            className="ed-foot-link"
          >
            barisgunaydin.com
          </a>
          <span className="ed-foot-sep">·</span>
          <a
            href="mailto:hi@barisgunaydin.com"
            className="ed-foot-link"
          >
            hi@barisgunaydin.com
          </a>
        </div>
      </footer>
    </div>
  );
}
