
import { useState, useEffect, useCallback, useRef } from 'react';
import { useWorkspaceStore } from '@/stores/workspace-store';
import type { TocHeading } from '@/lib/markdown/pipeline';

/**
 * Encapsulates all overlay/panel visibility state and their handlers.
 * Extracted from page.tsx to keep that file focused on routing/initialization.
 */
export function useViewerState(contentKey?: string | null) {
  const activeFileId = useWorkspaceStore((s) => s.activeFileId);

  // ── Overlay toggles ────────────────────────────────────────────────
  const [showPresentation, setShowPresentation] = useState(false);
  const [showSplitView, setShowSplitView] = useState(false);
  const [showDiffView, setShowDiffView] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // ── Derived viewer data ─────────────────────────────────────────────
  const [headings, setHeadings] = useState<TocHeading[]>([]);
  const [renderedHtml, setRenderedHtml] = useState('');

  // Presentation mode builds its deck from `renderedHtml`. Clear it on file
  // switch so a deck can never be assembled from the *previous* file's HTML
  // while the new file is still rendering; MarkdownRenderer repopulates it
  // on the next tick. Collab guests switch files through the shared doc
  // (syncedActiveFileId), not the local workspace store, so they pass that
  // id as `contentKey`.
  //
  // MarkdownRenderer reports HTML from its own effect, which runs BEFORE
  // this hook's effect. A render-cache hit (switching back to a previously
  // viewed file) reports synchronously in that child effect — so remember
  // which key the last report belonged to and skip the clear when the new
  // key already has fresh HTML. Async renders still clear first, then fill.
  const renderedKey = contentKey ?? activeFileId;
  const renderedKeyRef = useRef(renderedKey);
  renderedKeyRef.current = renderedKey;
  const reportedKeyRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (reportedKeyRef.current === renderedKey) return;
    setRenderedHtml('');
  }, [renderedKey]);

  // ── Stable callbacks ────────────────────────────────────────────────
  const handleHeadingsChange = useCallback((h: TocHeading[]) => {
    setHeadings(h);
  }, []);

  const handleHtmlRendered = useCallback((html: string) => {
    reportedKeyRef.current = renderedKeyRef.current;
    setRenderedHtml(html);
  }, []);

  const handleEditorSave = useCallback(async (newContent: string, targetFileId?: string) => {
    // Save to the file the editor was opened on (passed by the caller),
    // not whichever file is active by the time the save fires — a file
    // switch mid-edit must never flush one file's buffer into another.
    const fileId = targetFileId ?? activeFileId;
    if (!fileId) return;
    // (Pre-save snapshotting is handled inside MarkdownEditor via the
    // snapshots library — see lib/snapshots.ts createSnapshot calls.)
    const { db } = await import('@/lib/storage/db');
    try {
      await db.files.update(fileId, { content: newContent });
    } catch (err) {
      // The write failed (most likely IndexedDB quota exceeded). Surface it
      // loudly and keep the editor open so the user can copy their work out
      // — silently swallowing it would let them believe the save succeeded.
      console.error('[save] failed to persist file', err);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('markview:toast', {
          detail: { message: 'Save failed — storage may be full. Copy your text to be safe.' },
        }));
      }
      return;
    }
    // #12 Quiet save indicator — broadcast so WorkspaceTabs can pulse
    // a dot on the active tab for 800ms instead of showing a toast.
    // Plus a soft bronze chime through the atmosphere audio bus (only
    // audible if the user already unmuted ambient audio).
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('markview:file-saved', { detail: { fileId } }));
      void import('@/lib/atmosphere/audio').then(({ playUiSound }) => playUiSound('chime'));
    }
    // Reload content in store — only when the saved file is still the
    // active one (an unmount flush may land after a file switch). The
    // editor stays open; its content prop refreshes and the unsaved dot
    // clears, so save no longer kicks the user out of the overlay (and a
    // background tab-hide flush no longer closes it either).
    const store = useWorkspaceStore.getState();
    if (store.activeFileId === fileId) void store.setActiveFile(fileId);

    // Re-embed the file in the background — fire-and-forget so save UX
    // stays snappy. Failures (e.g. first-load model download still in
    // progress) are swallowed and re-tried on the next save.
    void (async () => {
      try {
        const workspaceId = useWorkspaceStore.getState().activeWorkspaceId;
        if (!workspaceId) return;
        const { embedFile } = await import('@/lib/embeddings');
        await embedFile(fileId, workspaceId, newContent);
      } catch {
        /* embeddings are best-effort */
      }
    })();
  }, [activeFileId]);

  return {
    // Overlay state
    showPresentation, setShowPresentation,
    showSplitView,    setShowSplitView,
    showDiffView,     setShowDiffView,
    showEditor,       setShowEditor,
    mobileSidebarOpen, setMobileSidebarOpen,
    // Viewer data
    headings,
    renderedHtml,
    // Callbacks
    handleHeadingsChange,
    handleHtmlRendered,
    handleEditorSave,
  };
}
