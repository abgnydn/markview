
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Search, FileText, Sparkles, Type } from 'lucide-react';
import { searchFiles, type SearchResult } from '@/lib/markdown/pipeline';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { useCollabStore } from '@/stores/collab-store';
import { db } from '@/lib/storage/db';
import { embedQuery, searchEmbeddings, backfillWorkspace, onModelStatus, type ModelStatus, type SimilarityHit } from '@/lib/embeddings';
import { EMBEDDINGS_OPT_IN_EVENT, isEmbeddingsOptedIn, setEmbeddingsOptedIn } from '@/lib/ai-consent';
import { useFocusReturn } from '@/hooks/use-focus-return';
import { useFocusTrap } from '@/hooks/use-focus-trap';

type Mode = 'text' | 'meaning';

/** Unified row shape for both literal + semantic results. */
interface DisplayRow {
  fileId: string;
  filename: string;
  label: string;       // file display label or fallback
  line: string;        // preview line
  lineNumber?: number;
  score?: number;      // semantic-only
  mode: Mode;
}

export function SearchDialog() {
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('text');
  const [query, setQuery] = useState('');
  const [textResults, setTextResults] = useState<SearchResult[]>([]);
  const [semResults, setSemResults] = useState<SimilarityHit[]>([]);
  const [semLoading, setSemLoading] = useState(false);
  const [modelStatus, setModelStatusState] = useState<ModelStatus>({ state: 'idle' });
  const [optedIn, setOptedIn] = useState<boolean>(() => isEmbeddingsOptedIn());
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useFocusReturn(isOpen);
  const dialogRef = useFocusTrap<HTMLDivElement>(isOpen);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const setActiveFile = useWorkspaceStore((s) => s.setActiveFile);
  const files = useWorkspaceStore((s) => s.files);

  // Guests search the shared workspace (the Y.Texts in the collab doc), not
  // their (usually empty) local workspace: local text grep over synced
  // files, no local-AI semantic mode (that index is per local workspace).
  const collabActive = useCollabStore((s) => s.isActive);
  const collabHost = useCollabStore((s) => s.isHost);
  const syncedFiles = useCollabStore((s) => s.syncedFiles);
  const setSyncedActiveFile = useCollabStore((s) => s.setSyncedActiveFile);
  const getYText = useCollabStore((s) => s.getYText);
  const isGuest = collabActive && !collabHost;

  // The semantic ("meaning") mode only exists for local workspaces.
  useEffect(() => {
    if (isGuest) setMode('text');
  }, [isGuest]);

  // ⌘K / Ctrl+K — open
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsOpen((v) => !v);
      }
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Embedding model status — surfaces "downloading…" the first time.
  useEffect(() => onModelStatus(setModelStatusState), []);

  // Keep the opt-in state in sync if consent is granted/revoked elsewhere.
  useEffect(() => {
    const onOptIn = (event: Event) => {
      setOptedIn(Boolean((event as CustomEvent<boolean>).detail));
    };
    window.addEventListener(EMBEDDINGS_OPT_IN_EVENT, onOptIn);
    return () => window.removeEventListener(EMBEDDINGS_OPT_IN_EVENT, onOptIn);
  }, []);

  const handleEnableEmbeddings = useCallback(() => {
    setEmbeddingsOptedIn(true);
    if (activeWorkspaceId) void backfillWorkspace(activeWorkspaceId);
  }, [activeWorkspaceId]);

  // Focus on open + reset state.
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setTextResults([]);
      setSemResults([]);
      setSelectedIndex(0);
      setOptedIn(isEmbeddingsOptedIn());
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Text search — fast, debounced, in-memory grep across all files.
  useEffect(() => {
    if (mode !== 'text' || !query) {
      setTextResults([]);
      return;
    }
    let cancelled = false;
    const doSearch = async () => {
      if (isGuest) {
        // Guests have no local rows: grep the shared doc's Y.Texts.
        const searchable = syncedFiles.map((f) => ({
          id: f.id,
          filename: f.filename,
          content: getYText(f.id)?.toString() ?? '',
        }));
        if (cancelled) return;
        setTextResults(searchFiles(searchable, query));
        setSelectedIndex(0);
        return;
      }
      if (!activeWorkspaceId) {
        if (!cancelled) setTextResults([]);
        return;
      }
      const dbFiles = await db.files.where('workspaceId').equals(activeWorkspaceId).toArray();
      if (cancelled) return;
      const searchable = dbFiles.map((f) => ({ id: f.id, filename: f.filename, content: f.content }));
      const r = searchFiles(searchable, query);
      setTextResults(r);
      setSelectedIndex(0);
    };
    const timer = setTimeout(doSearch, 150);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, activeWorkspaceId, mode, isGuest, syncedFiles, getYText]);

  // Semantic search — debounced longer (embedding takes longer than grep).
  // Requires explicit opt-in: no model download happens until the user asks.
  useEffect(() => {
    if (isGuest || mode !== 'meaning' || !activeWorkspaceId || !query.trim() || !optedIn) {
      setSemResults([]);
      setSemLoading(false);
      return;
    }
    let cancelled = false;
    setSemLoading(true);
    const timer = setTimeout(async () => {
      try {
        const v = await embedQuery(query);
        if (cancelled) return;
        const hits = await searchEmbeddings(activeWorkspaceId, v, { topK: 15 });
        if (cancelled) return;
        setSemResults(hits);
        setSelectedIndex(0);
      } catch {
        if (!cancelled) setSemResults([]);
      } finally {
        if (!cancelled) setSemLoading(false);
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, activeWorkspaceId, mode, optedIn, isGuest]);

  const findFile = (fileId: string) =>
    isGuest ? syncedFiles.find((f) => f.id === fileId) : files.find((f) => f.id === fileId);

  const rows: DisplayRow[] = mode === 'text'
    ? textResults.map((r) => ({
        fileId: r.fileId,
        filename: r.filename,
        label: findFile(r.fileId)?.displayName || r.filename,
        line: r.line,
        lineNumber: r.lineNumber,
        mode: 'text',
      }))
    : semResults.map((h) => ({
        fileId: h.fileId,
        filename: findFile(h.fileId)?.filename || '',
        label: findFile(h.fileId)?.displayName || 'untitled',
        line: h.preview,
        score: h.score,
        mode: 'meaning',
      }));

  const handleSelect = useCallback(
    (row: DisplayRow) => {
      if (isGuest) {
        setSyncedActiveFile(row.fileId);
      } else {
        setActiveFile(row.fileId);
      }
      setIsOpen(false);
    },
    [isGuest, setActiveFile, setSyncedActiveFile]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, rows.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && rows[selectedIndex]) {
      handleSelect(rows[selectedIndex]);
    } else if (e.key === 'Tab') {
      // Semantic search is local-workspace only; guests keep plain grep.
      if (isGuest) return;
      e.preventDefault();
      setMode((m) => (m === 'text' ? 'meaning' : 'text'));
    }
  };

  if (!isOpen) return null;

  const showDownloadHint = mode === 'meaning' && modelStatus.state === 'loading';
  const downloadPct = showDownloadHint && typeof modelStatus.progress === 'number'
    ? Math.round(modelStatus.progress)
    : null;

  return (
    <div className="search-overlay" onClick={() => setIsOpen(false)}>
      <div
        className="search-dialog"
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="search-input-wrapper">
          <Search size={20} className="search-input-icon" />
          <input
            ref={inputRef}
            type="text"
            className="search-input"
            aria-label="Search documents"
            placeholder={
              isGuest
                ? 'Search shared files…'
                : mode === 'text'
                  ? 'Search across all documents…'
                  : 'Describe what you\'re looking for…'
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          {!isGuest && (
            <div className="search-mode-toggle" role="tablist" title="Tab to switch">
              <button
                className={`search-mode-btn${mode === 'text' ? ' is-active' : ''}`}
                onClick={() => setMode('text')}
                title="Literal text match (fast)"
              >
                <Type size={11} /> text
              </button>
              <button
                className={`search-mode-btn${mode === 'meaning' ? ' is-active' : ''}`}
                onClick={() => setMode('meaning')}
                title="Semantic search via local embeddings"
              >
                <Sparkles size={11} /> meaning
              </button>
            </div>
          )}
          <kbd className="search-kbd">ESC</kbd>
        </div>

        {mode === 'meaning' && !optedIn && (
          <div className="search-model-status">
            <span>
              Semantic search needs the local MiniLM model (~23 MB). Enabling local AI
              downloads it once from huggingface.co and caches it in your browser; the
              optional atmosphere depth model (~50 MB) may also download when you use an
              atmosphere. Your notes stay on this device.
            </span>
            <button className="search-opt-in-btn" onClick={handleEnableEmbeddings}>
              Download &amp; enable
            </button>
          </div>
        )}

        {showDownloadHint && (
          <div className="search-model-status">
            Downloading local embedding model… {downloadPct !== null ? `${downloadPct}%` : ''}
            <div className="search-model-bar"><div style={{ width: `${downloadPct ?? 0}%` }} /></div>
            <span>One-time, ~23 MB. Cached forever after.</span>
          </div>
        )}

        {rows.length > 0 && (
          <div className="search-results">
            {rows.map((row, i) => (
              <button
                key={`${row.fileId}-${row.lineNumber ?? row.score ?? i}`}
                className={`search-result-item ${i === selectedIndex ? 'search-result-active' : ''}`}
                onClick={() => handleSelect(row)}
                onMouseEnter={() => setSelectedIndex(i)}
              >
                <FileText size={14} className="search-result-icon" />
                <div className="search-result-content">
                  <span className="search-result-file">{row.label}</span>
                  <span className="search-result-line">
                    {row.lineNumber !== undefined && (
                      <span className="search-result-ln">L{row.lineNumber}</span>
                    )}
                    {row.score !== undefined && (
                      <span className="search-result-score">{row.score.toFixed(2)}</span>
                    )}
                    {mode === 'text'
                      ? highlightMatch(row.line, query)
                      : <span>{row.line}</span>}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}

        {query && !semLoading && rows.length === 0 && !showDownloadHint && (optedIn || mode === 'text') && (
          <div className="search-empty">
            <p>
              {mode === 'text'
                ? isGuest
                  ? <>No literal match for &quot;{query}&quot; in the shared files.</>
                  : <>No literal match for &quot;{query}&quot;. Press <kbd>Tab</kbd> to search by meaning.</>
                : <>No semantically similar paragraphs yet. Save files at least once to build their embeddings.</>}
            </p>
          </div>
        )}

        {mode === 'meaning' && semLoading && query && (
          <div className="search-empty">
            <p>Embedding query…</p>
          </div>
        )}
        {/* Three nav surfaces exist (⌘K search, ⌘P commands/files,
            file browser) with no cross-signposting — one quiet footer
            line makes the split learnable. */}
        <div className="search-dialog-footer">
          {isGuest ? (
            <><kbd>⌘P</kbd> commands &amp; file jump</>
          ) : (
            <><kbd>Tab</kbd> exact ↔ meaning · <kbd>⌘P</kbd> commands &amp; file jump</>
          )}
        </div>
      </div>
    </div>
  );
}

function highlightMatch(text: string, query: string) {
  if (!query) return text;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return text;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + query.length);
  const after = text.slice(idx + query.length);
  return (
    <>
      {before}
      <mark className="search-highlight">{match}</mark>
      {after}
    </>
  );
}
