
import React, { useRef, useMemo, useState, useCallback, Suspense } from 'react';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { ErrorBoundary } from '@/components/error-boundary';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { useThemeStore } from '@/stores/theme-store';
import { useCollabStore } from '@/stores/collab-store';
import { Toolbar } from '@/components/viewer/toolbar';
import { Sidebar } from '@/components/viewer/sidebar';
import { MarkdownRenderer } from '@/components/viewer/markdown-renderer';
import { TableOfContents } from '@/components/viewer/toc';
import { AnnotationToolbar, AnnotationPanel } from '@/components/viewer/annotation-toolbar';
import { SearchDialog } from '@/components/viewer/search-dialog';
import { WorkspaceTabs } from '@/components/workspace/workspace-tabs';
import { ReadingProgress } from '@/components/viewer/reading-progress';
import { Breadcrumbs } from '@/components/viewer/breadcrumbs';
import { FrontmatterCard } from '@/components/viewer/frontmatter-card';
import { MiniMap } from '@/components/viewer/mini-map';
import { AnnotationsLayer } from '@/components/viewer/annotations-layer';
import { AutosaveWhisper } from '@/components/viewer/autosave-whisper';
import { CommandPalette } from '@/components/viewer/command-palette';

// Heavy user-triggered overlays — lazy so the cold-open chunk stays
// tight. The MarkdownEditor pulls in CodeMirror, PresentationMode pulls
// in reveal-style rendering, AiChat pulls transformers.js — none of it
// belongs on the path of "open a shared URL, just read."
const PresentationMode = lazyWithRetry(() => import('@/components/viewer/presentation-mode').then((m) => ({ default: m.PresentationMode })));
const SplitView = lazyWithRetry(() => import('@/components/viewer/split-view').then((m) => ({ default: m.SplitView })));
const DiffView = lazyWithRetry(() => import('@/components/viewer/diff-view').then((m) => ({ default: m.DiffView })));
const MarkdownEditor = lazyWithRetry(() => import('@/components/viewer/markdown-editor').then((m) => ({ default: m.MarkdownEditor })));
const FileBrowser = lazyWithRetry(() => import('@/components/viewer/file-browser').then((m) => ({ default: m.FileBrowser })));
const AiChat = lazyWithRetry(() => import('@/components/viewer/ai-chat').then((m) => ({ default: m.AiChat })));

// PresenceBar replaced by the floating <ShareStatus /> widget (bottom-right).
import { ShareStatus } from '@/components/collab/share-status';
import { PresenceAvatars } from '@/components/collab/presence-avatars';
import { RelatedNotes } from '@/components/viewer/related-notes';
import { BacklinksPanel } from '@/components/viewer/backlinks-panel';
import { PaintingAtmosphere } from '@/components/atmosphere/painting-atmosphere';
import { AtmosphereDots } from '@/components/atmosphere/atmosphere-dots';
const PaintingWorld = lazyWithRetry(() => import('@/components/atmosphere/painting-world').then((m) => ({ default: m.PaintingWorld })));
const SplatWorld = lazyWithRetry(() => import('@/components/atmosphere/splat-world').then((m) => ({ default: m.SplatWorld })));
import { useAtmosphereRotation } from '@/hooks/use-atmosphere-rotation';
import { useMediaQuery } from '@/hooks/use-media-query';
import { setAtmospherePaused } from '@/lib/atmosphere/pause';
import { useEmbeddingsBackfill } from '@/hooks/use-embeddings-backfill';
import { useViewerOverlays } from '@/hooks/use-viewer-overlays';
import { parseFrontmatter } from '@/lib/markdown/frontmatter';
import { hasTransclusion } from '@/lib/markdown/transclude';
import {
  toggleTaskAt,
  toggleTaskAtOffset,
  toggleTaskInYText,
  toggleTaskInYTextAtOffset,
  type TaskOrigin,
} from '@/lib/markdown/tasks';
import { useViewerState } from '@/hooks/use-viewer-state';
import { useKeyboardNav } from '@/hooks/use-keyboard-nav';
import { usePolishEffects } from '@/hooks/use-polish-effects';
import { useTextFragmentShare } from '@/hooks/use-text-fragment-share';
import { Upload } from 'lucide-react';

// The markdown punctuation the reading-stats count has always ignored.
const STATS_SKIP = new Set([35, 42, 96, 91, 93, 40, 41, 62, 45]); // # * ` [ ] ( ) > -
const STATS_UNICODE_SPACE = /\s/;

/**
 * Words + reading minutes in one pass.
 *
 * The previous implementation stripped punctuation with a regex and then
 * `split(/\s+/)`: for a 400 KB note that allocates ~60k strings on every
 * keystroke (the toolbar stats recompute per content change). Scanning the
 * string counts the same words with zero allocations.
 */
function calculateReadingStats(content: string) {
  let words = 0;
  let inWord = false;
  for (let i = 0; i < content.length; i++) {
    const c = content.charCodeAt(i);
    const isSpace = c < 128
      ? c === 32 || (c >= 9 && c <= 13)
      : STATS_UNICODE_SPACE.test(content[i]);
    if (isSpace) {
      inWord = false;
    } else if (!STATS_SKIP.has(c) && !inWord) {
      // Stripped punctuation neither starts nor ends a word — it is as if
      // the character were removed, matching the old replace-based count.
      inWord = true;
      words++;
    }
  }
  const minutes = Math.max(1, Math.ceil(words / 230));
  return { words, minutes };
}

interface ViewerPageProps {
  /** Called when user clicks the home/logo button */
  onGoHome: () => void;
  /** Ref for the hidden file-add input (managed by page.tsx) */
  addFilesInputRef: React.RefObject<HTMLInputElement | null>;
  /** Called when inter-workspace file navigation is needed */
  onNavigateToFile: (filename: string) => void;
}

/**
 * The full viewer shell rendered when a workspace is active.
 * All overlay/panel state lives in useViewerState; routing lives in page.tsx.
 */
export function ViewerPage({ onGoHome, addFilesInputRef, onNavigateToFile }: ViewerPageProps) {
  const focusMode = useThemeStore((s) => s.focusMode);
  const atmosphere = useThemeStore((s) => s.atmosphere);

  // Workspace data
  const addFiles = useWorkspaceStore((s) => s.addFiles);
  const files = useWorkspaceStore((s) => s.files);
  const activeFileId = useWorkspaceStore((s) => s.activeFileId);
  const activeFileContent = useWorkspaceStore((s) => s.activeFileContent);
  // Subscribe reactively — a .getState() snapshot here would pin the
  // backfill / related-notes to whatever workspace was active at first
  // render and not follow a workspace switch.
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const updateActiveFileContent = useWorkspaceStore((s) => s.updateActiveFileContent);
  const isContentLoading = useWorkspaceStore((s) => s.isContentLoading);

  // Interactive task lists — flip the matching `- [ ]`/`- [x]` line in the
  // source when its rendered checkbox is toggled, then persist. Documents
  // with transclusions pass the true source file/offset origin so a click on
  // an embedded task never toggles an unrelated task in the active file.
  // During a collab session the shared Y.Text is the source of truth: flip
  // the character there (host AND guests) so every peer sees the toggle
  // and a later editor flush can't revert it.
  const handleToggleTask = useCallback((index: number, checked: boolean, origin?: TaskOrigin | null) => {
    // Tracked document but this checkbox couldn't be mapped to a source
    // line — refuse instead of falling back to an active-file index.
    if (origin === null) return;

    const collab = useCollabStore.getState();
    const guest = collab.isActive && !collab.isHost;
    const activeId = guest ? collab.syncedActiveFileId : activeFileId;

    const applyToOrigin = async (targetId: string, offset: number) => {
      if (collab.isActive) {
        const yText = collab.getYText(targetId);
        if (yText) {
          if (!toggleTaskInYTextAtOffset(yText, offset, checked)) return;
          // Hosts mirror edits to the active file into their local reader;
          // embedded files update their Y.Text without touching the outer.
          if (!guest && targetId === activeId) void updateActiveFileContent(yText.toString());
          return;
        }
        if (guest) return; // guests have no local workspace row
      }
      const { db } = await import('@/lib/storage/db');
      const current = targetId === activeId && activeFileContent != null
        ? activeFileContent
        : (await db.files.get(targetId))?.content;
      if (current == null) return;
      const next = toggleTaskAtOffset(current, offset, checked);
      if (next === null) return;
      if (targetId === activeId) await updateActiveFileContent(next);
      else await db.files.update(targetId, { content: next });
    };

    if (origin) {
      const targetId = origin.sourceId ?? activeId;
      if (!targetId) return;
      void applyToOrigin(targetId, origin.offset).catch((err) => {
        console.warn('[viewer] failed to toggle transcluded task', err);
      });
      return;
    }

    // No transclusion expansion: the rendered checkbox index maps directly
    // to the active file's Nth task line.
    const fileId = activeId;
    const yText = collab.isActive && fileId ? collab.getYText(fileId) : null;
    if (yText) {
      if (!toggleTaskInYText(yText, index, checked)) return;
      // Hosts mirror the flip into their local reader copy immediately;
      // guests have no local workspace row — their reader updates from the
      // Y.Text content observer in collab-store.
      if (!guest) void updateActiveFileContent(yText.toString());
      return;
    }
    if (activeFileContent == null) return;
    const next = toggleTaskAt(activeFileContent, index, checked);
    if (next !== null) void updateActiveFileContent(next);
  }, [activeFileContent, activeFileId, updateActiveFileContent]);

  // Collab
  const collabIsActive = useCollabStore((s) => s.isActive);
  const collabIsHost = useCollabStore((s) => s.isHost);
  const collabHostDisconnected = useCollabStore((s) => s.hostDisconnected);
  const syncedFiles = useCollabStore((s) => s.syncedFiles);
  const syncedActiveFileId = useCollabStore((s) => s.syncedActiveFileId);
  const syncedActiveFileContent = useCollabStore((s) => s.syncedActiveFileContent);
  const collabContentRevision = useCollabStore((s) => s.contentRevision);
  const setSyncedActiveFile = useCollabStore((s) => s.setSyncedActiveFile);
  const getYText = useCollabStore((s) => s.getYText);
  // Guest mode: collab co-editor — no local workspace, everything comes
  // from the shared Y.Doc.
  const isGuestMode = collabIsActive && !collabIsHost;

  // Force transclusion re-resolution when any shared file changes and the
  // active document actually embeds another note; nontranscluded documents
  // keep a stable resolver identity so peer edits in other files don't
  // re-render them.
  const activeRawContent = isGuestMode ? syncedActiveFileContent : activeFileContent;
  const transclusionRevision = activeRawContent && hasTransclusion(activeRawContent)
    ? collabContentRevision
    : 0;

  // Resolve `![[note]]` transclusions to full source + file id (heading
  // selection happens in the expander so task offsets stay exact). Guests
  // read the shared doc's synced files (their local workspace may hold
  // unrelated notes, or nothing); local users read the active workspace's
  // IndexedDB rows, preferring live Y.Text content during a host session.
  const resolveTransclusion = useCallback(async (name: string) => {
    // Read by the dependency below: changes to an embedded shared file bump
    // the revision, replacing this callback so MarkdownRenderer re-expands.
    void transclusionRevision;
    const { findTransclusionTarget } = await import('@/lib/markdown/transclude');
    if (isGuestMode) {
      const match = findTransclusionTarget(syncedFiles, name);
      if (!match) return null;
      return { fileId: match.id, content: getYText(match.id)?.toString() ?? '' };
    }
    if (!activeWorkspaceId) return null;
    const { db } = await import('@/lib/storage/db');
    const files = await db.files.where('workspaceId').equals(activeWorkspaceId).toArray();
    const match = findTransclusionTarget(files, name);
    if (!match) return null;
    const collab = useCollabStore.getState();
    const yText = collab.isActive ? collab.getYText(match.id) : null;
    return { fileId: match.id, content: yText ? yText.toString() : match.content };
  }, [activeWorkspaceId, isGuestMode, syncedFiles, getYText, transclusionRevision]);

  // ── Drag-and-drop state ──────────────────────────────────────────
  const [isDragging, setIsDragging] = useState(false);
  const dragCounter = useRef(0);

  // Overlay state + their keyboard shortcuts (⌘J for chat, Esc closes
  // whichever is open). One hook owns the whole stack. Both overlays browse
  // local workspaces, so guests (shared view only) can't open them.
  const {
    fileBrowserOpen, setFileBrowserOpen,
    aiChatOpen, setAiChatOpen,
  } = useViewerOverlays(!isGuestMode);

  // Bumps when the atmosphere painting should re-pick — handles both
  // the sidebar cycle/shuffle buttons AND timed rotation (hourly, 5m).
  const paintingNonce = useAtmosphereRotation(atmosphere);

  // At phone widths the reading paper spans the full viewport, so the
  // painting, particles and the ~300-400 KB artwork image would load and
  // composite entirely behind it. Don't mount PaintingAtmosphere there; the
  // paper palette still comes from html[data-atmosphere].
  const phonePaperOnly = useMediaQuery('(max-width: 768px)');

  // "Go inside the painting" — the AtmosphereDots Footprints button
  // dispatches markview:enter-painting; we resolve the current
  // painting's image URL and mount the walkable PaintingWorld.
  const [world, setWorld] = useState<{ src: string; splat: boolean } | null>(null);
  // Stable identity matters: onClose is in the world components' effect
  // deps — an inline closure would tear down and rebuild the entire 3D
  // scene (terrain, 24 page textures, creatures) on every ViewerPage
  // re-render while a world is open.
  const closeWorld = React.useCallback(() => setWorld(null), []);
  React.useEffect(() => {
    const onEnter = () => {
      if (atmosphere === 'none') return;
      // Volumetric mode (`v`, persisted in sessionStorage) → enter the
      // painting as a navigable Gaussian-splat cloud; otherwise the
      // walkable depth-terrain world.
      const splat = (() => {
        try { return sessionStorage.getItem('mv-splat') === '1'; } catch { return false; }
      })();
      void import('@/components/atmosphere/atmospheres').then(({ pickPaintingFor }) => {
        const p = pickPaintingFor(atmosphere as Exclude<typeof atmosphere, 'none'>);
        setWorld({ src: p.imageSrc, splat });
      });
    };
    window.addEventListener('markview:enter-painting', onEnter);
    return () => window.removeEventListener('markview:enter-painting', onEnter);
  }, [atmosphere]);

  // Lazy-embed every file that doesn't have vectors yet (powers
  // semantic search + related-notes + AI chat). Triggers the one-time
  // MiniLM download on first run.
  useEmbeddingsBackfill(activeWorkspaceId);

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // Guests can't add files to the shared workspace — never show the
    // local-workspace drop overlay for them.
    if (isGuestMode) return;
    dragCounter.current++;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDragging(true);
    }
  }, [isGuestMode]);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current--;
    if (dragCounter.current === 0) {
      setIsDragging(false);
    }
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    const childHandled = e.defaultPrevented;
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current = 0;
    setIsDragging(false);

    // An editor-handled drop still clears the workspace overlay, but must
    // not also be interpreted as a request to import files into the viewer.
    if (childHandled) return;

    const droppedFiles = e.dataTransfer.files;
    if (!droppedFiles || droppedFiles.length === 0) return;

    if (isGuestMode) {
      // The host owns the shared workspace: a guest drop can't add to it,
      // and it must not silently seed their local workspace either.
      window.dispatchEvent(new CustomEvent('markview:toast', {
        detail: { message: 'Files can’t be added to a shared session — ask the host to add them.' },
      }));
      return;
    }

    const results: { filename: string; content: string }[] = [];
    for (const file of Array.from(droppedFiles)) {
      if (file.name.match(/\.(md|markdown)$/i)) {
        const content = await file.text();
        results.push({ filename: file.name, content });
      }
    }
    if (results.length > 0) {
      addFiles(results);
    } else {
      // The drop contained no readable markdown — say so instead of the
      // overlay just vanishing (looks broken otherwise).
      window.dispatchEvent(new CustomEvent('markview:toast', {
        detail: { message: 'Only markdown files (.md, .markdown) can be opened.' },
      }));
    }
  }, [addFiles, isGuestMode]);

  // All overlay/panel state from the hook
  const {
    showPresentation, setShowPresentation,
    showSplitView,    setShowSplitView,
    showDiffView,     setShowDiffView,
    showEditor,       setShowEditor,
    mobileSidebarOpen, setMobileSidebarOpen,
    headings,
    renderedHtml,
    handleHeadingsChange,
    handleHtmlRendered,
    handleEditorSave,
  } = useViewerState(isGuestMode ? syncedActiveFileId : undefined);

  // Keyboard shortcuts
  useKeyboardNav();
  usePolishEffects();
  useTextFragmentShare();

  const contentRef = useRef<HTMLDivElement>(null);

  // Scroll to top whenever the active file changes. zen.css makes
  // .viewer-main overflow: visible, so the WINDOW is the scroller and
  // the reset must go through it. Reconciled with the store's per-file
  // scroll memory (N16): the store restores the saved position on a
  // double-rAF after the commit, so when a saved position exists we
  // leave the window alone and let that restore win; with no saved
  // position this opens the file at top (the store's default, too).
  React.useEffect(() => {
    let saved = 0;
    try {
      saved = parseInt(localStorage.getItem(`mv-scroll-${activeFileId}`) || '0', 10) || 0;
    } catch { /* ignore */ }
    if (!saved) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeFileId]);

  // P opens presentation mode — the toolbar tooltip has always advertised
  // "(P)"; make the key real. Guarded like the other single-key shortcuts.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'p' && e.key !== 'P') || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;
      if (showPresentation || showEditor) return;
      e.preventDefault();
      setShowPresentation(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showPresentation, showEditor, setShowPresentation]);

  // E opens the editor — the welcome doc has promised this key since day
  // one but no handler existed, and the real path (hover the top edge →
  // ⋮ → Edit file) is three hidden steps for the product's primary verb.
  // Guests edit the shared doc too, so the key works for everyone.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'e' && e.key !== 'E') || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;
      if (showPresentation || showEditor) return;
      e.preventDefault();
      setShowEditor(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showPresentation, showEditor, setShowEditor]);

  // Guest mode: collab co-editor — no local workspace, everything comes
  // from the shared Y.Doc (isGuestMode defined with the collab selectors).
  const activeFile = files.find((f) => f.id === activeFileId);
  const effectiveActiveFile = isGuestMode
    ? syncedFiles.find((f) => f.id === syncedActiveFileId)
    : activeFile;
  // Guests have no LOCAL files — their document arrives over the wire.
  // Everything below (frontmatter, render, stats) must read this, not
  // activeFileContent, or a guest sees a blank pane despite a live session.
  const effectiveContent = isGuestMode ? syncedActiveFileContent : activeFileContent;

  // Full-screen overlays hide the reader behind an opaque backdrop
  // (presentation, walkable painting world) or a frosted one (editor), so
  // the atmosphere's WebGL loops and CSS drift layers would burn GPU for
  // motion nobody can see. Pause them while any of those overlays is up.
  const atmosphereCovered =
    world !== null ||
    showPresentation ||
    (showEditor && (isGuestMode ? syncedActiveFileId != null : activeFileId != null && activeFileContent != null));
  React.useEffect(() => {
    setAtmospherePaused(atmosphereCovered);
    return () => setAtmospherePaused(false);
  }, [atmosphereCovered]);

  // Derived values
  const frontmatterResult = useMemo(() => {
    if (!effectiveContent) return null;
    return parseFrontmatter(effectiveContent);
  }, [effectiveContent]);

  // Inter-document link targets + validation: guests resolve names against
  // the shared doc's synced files, not their local workspace.
  const workspaceFileNames = useMemo(
    () => (isGuestMode ? syncedFiles : files).map((f) => f.filename.split('/').pop() || f.filename),
    [isGuestMode, syncedFiles, files]
  );

  // Clicking an internal .md link inside the rendered doc: guests jump
  // through the shared doc; local users keep the route's workspace handler.
  const handleNavigateToFile = useCallback((filename: string) => {
    if (!isGuestMode) {
      onNavigateToFile(filename);
      return;
    }
    let name = filename;
    try { name = decodeURIComponent(filename); } catch { /* malformed percent-encoding */ }
    const lower = name.toLowerCase();
    const basename = lower.split('/').pop() || lower;
    const target = syncedFiles.find((f) => {
      const file = f.filename.toLowerCase();
      return file === lower || file === `${lower}.md`;
    }) ?? syncedFiles.find((f) => {
      const file = f.filename.toLowerCase();
      const fileBase = file.split('/').pop() || file;
      return fileBase === basename || fileBase === `${basename}.md`;
    });
    if (target) setSyncedActiveFile(target.id);
  }, [isGuestMode, onNavigateToFile, syncedFiles, setSyncedActiveFile]);

  const readingStats = useMemo(() => {
    if (!effectiveContent) return null;
    return calculateReadingStats(effectiveContent);
  }, [effectiveContent]);

  const displayFilename = effectiveActiveFile?.filename || 'untitled';

  return (
    <div
      className={`app ${focusMode ? 'focus-mode' : ''}`}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* Zen hover zones — three invisible 16px strips at the edges that
          reveal chrome only when the cursor genuinely reaches for it.
          Without these, `.toolbar:hover` would fire on the whole shell. */}
      <div className="zen-zone zen-zone-top" aria-hidden="true" />
      <div className="zen-zone zen-zone-left" aria-hidden="true" />
      <div className="zen-zone zen-zone-right" aria-hidden="true" />
      {isDragging && (
        <div className="viewer-drop-overlay">
          <div className="viewer-drop-content">
            <Upload size={48} className="viewer-drop-icon" />
            <h2 className="viewer-drop-title">Drop your .md files here</h2>
            <p className="viewer-drop-subtitle">Files will be added to the current workspace</p>
          </div>
        </div>
      )}
      <Toolbar
        exportDoc={isGuestMode && effectiveActiveFile && effectiveContent != null
          ? { filename: effectiveActiveFile.filename, content: effectiveContent }
          : null}
        onAddFiles={isGuestMode ? undefined : () => addFilesInputRef.current?.click()}
        onNewFile={isGuestMode ? undefined : async () => {
          const ws = useWorkspaceStore.getState();
          const names = new Set(ws.files.map((f) => f.filename.toLowerCase()));
          let name = 'untitled.md';
          for (let n = 2; names.has(name.toLowerCase()); n++) name = `untitled-${n}.md`;
          await ws.addFiles([{ filename: name, content: '# Untitled\n\n' }]);
          const created = useWorkspaceStore.getState().files.slice(-1)[0];
          if (created) { await ws.setActiveFile(created.id); setShowEditor(true); }
        }}
        readingStats={readingStats}
        onTogglePresentation={() => setShowPresentation(true)}
        onToggleSplitView={isGuestMode ? undefined : () => setShowSplitView(!showSplitView)}
        onToggleDiffView={isGuestMode ? undefined : () => setShowDiffView(true)}
        onToggleEditor={() => setShowEditor(true)}
        onOpenFileBrowser={isGuestMode ? undefined : () => setFileBrowserOpen(true)}
        onOpenAiChat={isGuestMode ? undefined : () => setAiChatOpen(true)}
        onGoHome={onGoHome}
        onToggleSidebar={() => setMobileSidebarOpen(!mobileSidebarOpen)}
      />
      {atmosphere !== 'none' && !phonePaperOnly && (
        <PaintingAtmosphere atmosphere={atmosphere} paintingNonce={paintingNonce} />
      )}
      {world && (
        <Suspense fallback={null}>
          {world.splat ? (
            <SplatWorld src={world.src} kind={atmosphere} onClose={closeWorld} />
          ) : (
            <PaintingWorld src={world.src} kind={atmosphere} onClose={closeWorld} />
          )}
        </Suspense>
      )}
      <ShareStatus />
      <PresenceAvatars />
      <AnnotationsLayer
        fileId={isGuestMode ? null : activeFileId}
        refreshKey={(isGuestMode ? syncedActiveFileId : activeFileId) ?? ''}
      />
      <AutosaveWhisper />
      <CommandPalette />
      <AtmosphereDots />
      <WorkspaceTabs />

      {/* Standalone "+ new workspace" drop target. Becomes visible only
          while a sidebar file is being dragged. Drop a file here to
          promote it into its own brand-new workspace. */}
      <div
        className="workspace-tab-new-drop-standalone"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('application/x-markview-file')) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            (e.currentTarget as HTMLElement).classList.add('is-hot');
          }
        }}
        onDragLeave={(e) => {
          (e.currentTarget as HTMLElement).classList.remove('is-hot');
        }}
        onDrop={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).classList.remove('is-hot');
          const fileId = e.dataTransfer.getData('application/x-markview-file');
          if (fileId) {
            void useWorkspaceStore.getState().promoteFileToNewWorkspace(fileId);
          }
        }}
        aria-hidden="true"
      >
        + Drop here to make it its own workspace
      </div>

      {/* Hidden file input — the "+" button in the toolbar calls
          `addFilesInputRef.current.click()`. We read each .md / .markdown
          file's text and append to the active workspace. */}
      <input
        ref={addFilesInputRef}
        type="file"
        accept=".md,.markdown,text/markdown"
        multiple
        style={{ display: 'none' }}
        onChange={async (e) => {
          const picked = e.target.files;
          if (!picked || picked.length === 0) return;
          if (isGuestMode) {
            // Guests can't add to the shared workspace — never seed the
            // local workspace behind the shared view.
            e.target.value = '';
            return;
          }
          const incoming: { filename: string; content: string }[] = [];
          for (const f of Array.from(picked)) {
            try {
              const content = await f.text();
              incoming.push({ filename: f.name, content });
            } catch (err) {
              console.warn('failed to read file', f.name, err);
            }
          }
          if (incoming.length > 0) {
            await useWorkspaceStore.getState().addFiles(incoming);
          }
          // reset so picking the same file twice fires another change
          e.target.value = '';
        }}
      />

      {fileBrowserOpen && !isGuestMode && (
        <Suspense fallback={null}>
          <FileBrowser onClose={() => setFileBrowserOpen(false)} />
        </Suspense>
      )}


      {aiChatOpen && !isGuestMode && (
        <Suspense fallback={null}>
          <AiChat onClose={() => setAiChatOpen(false)} />
        </Suspense>
      )}

      <div className="viewer-layout">
        {mobileSidebarOpen && (
          <div className="sidebar-backdrop" onClick={() => setMobileSidebarOpen(false)} />
        )}
        {!focusMode && (
          <Sidebar
            className={mobileSidebarOpen ? 'sidebar-mobile-open' : ''}
            onFileSelect={() => setMobileSidebarOpen(false)}
          />
        )}
        <main className="viewer-main" ref={contentRef}>
          <ReadingProgress />
          <div className="viewer-content">
            <Breadcrumbs filepath={displayFilename} />
            <div className="viewer-file-header">
              <h2 className="viewer-filename">
                {displayFilename.split('/').pop()?.replace(/\.md$/i, '') || displayFilename}
              </h2>
            </div>
            {frontmatterResult && Object.keys(frontmatterResult.data).length > 0 && (
              <FrontmatterCard data={frontmatterResult.data} />
            )}

            {isContentLoading ? (
              <div className="content-loading">
                <div className="skeleton-line skeleton-title" />
                <div className="skeleton-line skeleton-long" />
                <div className="skeleton-line skeleton-full" />
                <div className="skeleton-line skeleton-medium" />
                <div className="skeleton-line skeleton-long" />
                <div className="skeleton-block" />
                <div className="skeleton-line skeleton-subtitle" />
                <div className="skeleton-line skeleton-full" />
                <div className="skeleton-line skeleton-long" />
                <div className="skeleton-line skeleton-short" />
              </div>
            ) : effectiveContent != null ? (
              <MarkdownRenderer
                content={frontmatterResult ? frontmatterResult.content : effectiveContent}
                taskRootOffset={
                  effectiveContent != null && frontmatterResult
                    ? effectiveContent.length - frontmatterResult.content.length
                    : 0
                }
                onHeadingsChange={handleHeadingsChange}
                onHtmlRendered={handleHtmlRendered}
                onNavigateToFile={handleNavigateToFile}
                workspaceFiles={workspaceFileNames}
                onToggleTask={handleToggleTask}
                resolveTransclusion={resolveTransclusion}
              />
            ) : (
              // Actionable empty state — the toolbar is hover-hidden, so
              // without an in-content CTA there is no discoverable next step
              // after deleting the last file.
              <div className="viewer-empty-state" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', minHeight: '60vh', userSelect: 'none' }}>
                <img src="/icon-512.png" alt="" style={{ width: 96, height: 96, opacity: 0.25, filter: 'grayscale(100%) drop-shadow(0 0 40px rgba(255,255,255,0.1))' }} />
                <h3 style={{ marginTop: 20, fontSize: 24, fontWeight: 700, letterSpacing: '-0.03em', opacity: 0.5 }}>No document open</h3>
                <p style={{ marginTop: 6, fontSize: 14, opacity: 0.45 }}>
                  {isGuestMode ? 'The shared workspace has no files yet.' : 'Drop a .md file anywhere, or'}
                </p>
                {!isGuestMode && (
                  <button
                    className="viewer-empty-add-btn"
                    onClick={() => addFilesInputRef.current?.click()}
                    style={{ marginTop: 14, padding: '10px 22px', borderRadius: 10, border: '1px solid var(--border-muted, #333)', background: 'transparent', color: 'inherit', fontSize: 14, cursor: 'pointer' }}
                  >
                    Add markdown files…
                  </button>
                )}
              </div>
            )}
            {!isGuestMode && activeFileId && (
              <AnnotationToolbar fileId={activeFileId} containerRef={contentRef} />
            )}
            {!isGuestMode && activeFileId && (
              <AnnotationPanel fileId={activeFileId} />
            )}
          </div>
        </main>
        {!focusMode && (
          <div className="viewer-right-rail">
            <TableOfContents headings={headings} scrollContainerRef={contentRef} />
            <MiniMap refreshKey={(isGuestMode ? syncedActiveFileId : activeFileId) ?? ''} />
            {/* Backlinks + related notes are computed from the LOCAL workspace
                (IndexedDB rows + embeddings). Guests are reading the shared
                doc, so local-only panels would describe the wrong file. */}
            {!isGuestMode && (
              <>
                <BacklinksPanel fileId={activeFileId} workspaceId={activeWorkspaceId} />
                <RelatedNotes
                  content={activeFileContent}
                  fileId={activeFileId}
                  workspaceId={activeWorkspaceId}
                />
              </>
            )}
          </div>
        )}
        {showSplitView && activeFileId && (
          <Suspense fallback={null}>
            <SplitView mainFileId={activeFileId} onClose={() => setShowSplitView(false)} />
          </Suspense>
        )}
      </div>

      <SearchDialog />

      {/* Overlays */}
      {showPresentation && renderedHtml && (
        <Suspense fallback={null}>
          <PresentationMode
            html={renderedHtml}
            onClose={() => setShowPresentation(false)}
          />
        </Suspense>
      )}

      {showDiffView && activeFileId && (
        <Suspense fallback={null}>
          <DiffView
            fileAId={activeFileId}
            onClose={() => setShowDiffView(false)}
          />
        </Suspense>
      )}

      {showEditor && (() => {
        // During a collab session the editor binds CodeMirror to the shared
        // Y.Text so edits stream peer-to-peer in real time — the host and
        // every guest use the same binding, and y-codemirror.next renders
        // remote cursors. Solo mode leaves yText undefined and seeds from
        // `content`. The editor is keyed by file id and its onSave bound
        // to that same id, so a file switch while the overlay is open
        // remounts a fresh editor and any unsaved buffer flushes to the
        // file it belongs to — never to whichever file happens to be
        // active at save time. Guests have no local rows, so their saves
        // are no-ops: the Y.Text is the source of truth and the host
        // persists it.
        const collab = useCollabStore.getState();
        const editorFileId = isGuestMode ? syncedActiveFileId : activeFileId;
        const editorContent = isGuestMode ? syncedActiveFileContent : activeFileContent;
        if (!editorFileId || editorContent == null) return null;
        const yText = collabIsActive ? collab.getYText(editorFileId) ?? undefined : undefined;
        // A guest's document only exists in the shared doc — never fall
        // back to a solo editor that would edit nothing shared.
        if (isGuestMode && !yText) return null;
        const awareness = collabIsActive ? collab.getAwareness() ?? undefined : undefined;
        return (
          // Boundary around the editor specifically: if its chunk fails to
          // load (e.g. offline, first-ever open), the viewer behind it stays
          // alive and the user gets a recovery card instead of a black screen.
          // Retry closes the editor, returning to the reader.
          <ErrorBoundary label="editor" onReset={() => setShowEditor(false)}>
            <Suspense fallback={null}>
              <MarkdownEditor
                key={editorFileId}
                content={editorContent}
                filename={effectiveActiveFile?.filename || 'untitled.md'}
                fileId={isGuestMode ? undefined : activeFile?.id}
                workspaceId={isGuestMode ? undefined : activeWorkspaceId || undefined}
                onSave={isGuestMode ? () => {} : (newContent) => handleEditorSave(newContent, editorFileId)}
                onClose={() => setShowEditor(false)}
                yText={yText}
                awareness={awareness}
                collabMode={collabIsActive ? (isGuestMode ? 'guest' : 'host') : undefined}
                hostDisconnected={collabHostDisconnected}
                onSaveCopy={isGuestMode ? async () => {
                  const ok = await useCollabStore.getState().saveSessionCopy();
                  if (!ok) throw new Error('copy failed');
                } : undefined}
              />
            </Suspense>
          </ErrorBoundary>
        );
      })()}

    </div>
  );
}
