
import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Download,
  ClipboardCopy,
  FileText,
  FileArchive,
  Globe,
  Printer,
  Copy,
  Check,
  Image,
  FileSpreadsheet,
  Presentation,
  FileCode,
  LayoutDashboard,
  Link2,
  AlertCircle,
} from 'lucide-react';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { useCollabStore } from '@/stores/collab-store';
import { parseFrontmatter } from '@/lib/markdown/frontmatter';
import {
  expandTransclusions,
  extractSection,
  findTransclusionTarget,
  hasTransclusion,
  resolveTransclusionFromFiles,
} from '@/lib/markdown/transclude';
import { useThemeStore } from '@/stores/theme-store';
import {
  copyAsMarkdown,
  copyAsHtml,
  downloadMarkdown,
  downloadWorkspaceZip,
  downloadAsHtml,
  printDocument,
} from '@/lib/export/export-utils';

interface ExportMenuProps {
  /** `button` (default) renders the standalone toolbar icon. `menu-item`
   *  renders a full-width row for use inside the toolbar's "More" menu, with
   *  the export panel opening as a flyout. */
  variant?: 'button' | 'menu-item';
  /** When set, export only this shared document (no local workspace exports). */
  sharedDoc?: { filename: string; content: string } | null;
}

export function ExportMenu({ variant = 'button', sharedDoc = null }: ExportMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const activeFileId = useWorkspaceStore((s) => s.activeFileId);
  const activeFileContent = useWorkspaceStore((s) => s.activeFileContent);
  const files = useWorkspaceStore((s) => s.files);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const resolved = useThemeStore((s) => s.resolved);

  const localFile = files.find((f) => f.id === activeFileId);
  const activeWorkspace = workspaces.find((ws) => ws.id === activeWorkspaceId);
  const isSharedDocMode = sharedDoc != null;
  const activeFile = isSharedDocMode ? { filename: sharedDoc.filename } : localFile;
  const effectiveContent = isSharedDocMode ? sharedDoc.content : activeFileContent;
  const canExportWorkspace = !isSharedDocMode && !!activeWorkspaceId && !!activeWorkspace;

  // Rendered exports must match the on-screen document: strip YAML
  // frontmatter, expand `![[note]]` transclusions (guests from the shared
  // Y.Doc files, local users from the active workspace) and then let each
  // renderer handle wikilinks. Raw markdown download/copy intentionally
  // keeps the untouched source.
  const prepareRenderableContent = useCallback(async (): Promise<string | null> => {
    if (!effectiveContent) return null;
    const body = parseFrontmatter(effectiveContent).content;
    if (!hasTransclusion(body)) return body;
    if (isSharedDocMode) {
      const collab = useCollabStore.getState();
      return expandTransclusions(body, async (name, heading) =>
        resolveTransclusionFromFiles(
          collab.syncedFiles,
          (id) => collab.getYText(id)?.toString(),
          name,
          heading,
        ));
    }
    if (!activeWorkspaceId) return body;
    const { db } = await import('@/lib/storage/db');
    const files = await db.files.where('workspaceId').equals(activeWorkspaceId).toArray();
    return expandTransclusions(body, async (name, heading) => {
      const match = findTransclusionTarget(files, name);
      if (!match) return null;
      return heading ? extractSection(match.content, heading) : match.content;
    });
  }, [effectiveContent, isSharedDocMode, activeWorkspaceId]);

  // Close menu on outside click, or Esc (which also refocuses the trigger
  // so keyboard users aren't stranded).
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
      menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    };
    document.addEventListener('mousedown', handler);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', handler);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [isOpen]);

  // Toast auto-dismiss
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2000);
    return () => clearTimeout(timer);
  }, [toast]);

  const showToast = (msg: string) => {
    setToast(msg);
    setLoading(null);
    setIsOpen(false);
  };

  const withLoading = useCallback(
    (label: string, fn: () => Promise<void>) => {
      return async () => {
        setLoading(label);
        try {
          await fn();
          showToast(label);
        } catch (e) {
          console.error(`Export error (${label}):`, e);
          showToast(`Failed: ${label}`);
        } finally {
          setLoading(null);
        }
      };
    },
    []
  );

  // ── Copy handlers ───────────────────────────────────────────────────
  const handleCopyMarkdown = useCallback(
    withLoading('Copied as Markdown', async () => {
      if (!effectiveContent) return;
      await copyAsMarkdown(effectiveContent);
    }),
    [effectiveContent]
  );

  const handleCopyHtml = useCallback(
    withLoading('Copied as rich HTML', async () => {
      const content = await prepareRenderableContent();
      if (!content) return;
      await copyAsHtml(content);
    }),
    [prepareRenderableContent]
  );

  const handleCopyImage = useCallback(
    withLoading('Copied as Image', async () => {
      const { copyAsImage } = await import('@/lib/export/export-image');
      await copyAsImage();
    }),
    []
  );

  // ── Download handlers ───────────────────────────────────────────────
  const handleDownloadMd = useCallback(
    withLoading('Downloaded .md', async () => {
      if (!activeFile || !effectiveContent) return;
      downloadMarkdown(activeFile.filename, effectiveContent);
    }),
    [activeFile, effectiveContent]
  );

  const handleDownloadZip = useCallback(
    withLoading('Downloaded .zip', async () => {
      if (!canExportWorkspace || !activeWorkspaceId || !activeWorkspace) return;
      await downloadWorkspaceZip(activeWorkspaceId, activeWorkspace.title);
    }),
    [canExportWorkspace, activeWorkspaceId, activeWorkspace]
  );

  const handleDownloadHtml = useCallback(
    withLoading('Downloaded .html', async () => {
      const content = await prepareRenderableContent();
      if (!activeFile || !content) return;
      await downloadAsHtml(activeFile.filename, content, resolved);
    }),
    [activeFile, prepareRenderableContent, resolved]
  );

  const handleDownloadPdf = useCallback(
    withLoading('Downloaded PDF', async () => {
      const content = await prepareRenderableContent();
      if (!activeFile || !content) return;
      const { downloadAsPdf } = await import('@/lib/export/export-pdf');
      await downloadAsPdf(activeFile.filename, content, resolved);
    }),
    [activeFile, prepareRenderableContent, resolved]
  );

  const handleDownloadDocx = useCallback(
    withLoading('Downloaded .docx', async () => {
      const content = await prepareRenderableContent();
      if (!activeFile || !content) return;
      const { downloadAsDocx } = await import('@/lib/export/export-docx');
      await downloadAsDocx(activeFile.filename, content);
    }),
    [activeFile, prepareRenderableContent]
  );

  const handleDownloadPptx = useCallback(
    withLoading('Downloaded .pptx', async () => {
      const content = await prepareRenderableContent();
      if (!activeFile || !content) return;
      const { downloadAsPptx } = await import('@/lib/export/export-pptx');
      await downloadAsPptx(activeFile.filename, content, resolved);
    }),
    [activeFile, prepareRenderableContent, resolved]
  );

  const handleDownloadPng = useCallback(
    withLoading('Downloaded .png', async () => {
      if (!activeFile) return;
      const { downloadAsImage } = await import('@/lib/export/export-image');
      await downloadAsImage(activeFile.filename, 'png');
    }),
    [activeFile]
  );

  const handleDownloadSvg = useCallback(
    withLoading('Downloaded .svg', async () => {
      if (!activeFile) return;
      const { downloadAsImage } = await import('@/lib/export/export-image');
      await downloadAsImage(activeFile.filename, 'svg');
    }),
    [activeFile]
  );

  // ── Convert handlers ────────────────────────────────────────────────
  const handleDownloadRst = useCallback(
    withLoading('Downloaded .rst', async () => {
      const content = await prepareRenderableContent();
      if (!activeFile || !content) return;
      const { downloadAsRst } = await import('@/lib/export/export-convert');
      downloadAsRst(activeFile.filename, content);
    }),
    [activeFile, prepareRenderableContent]
  );

  const handleDownloadAdoc = useCallback(
    withLoading('Downloaded .adoc', async () => {
      const content = await prepareRenderableContent();
      if (!activeFile || !content) return;
      const { downloadAsAsciidoc } = await import('@/lib/export/export-convert');
      downloadAsAsciidoc(activeFile.filename, content);
    }),
    [activeFile, prepareRenderableContent]
  );

  // ── Workspace handlers ──────────────────────────────────────────────
  const handleDownloadSite = useCallback(
    withLoading('Downloaded static site', async () => {
      if (!canExportWorkspace || !activeWorkspaceId || !activeWorkspace) return;
      const { downloadAsStaticSite } = await import('@/lib/export/export-site');
      await downloadAsStaticSite(activeWorkspaceId, activeWorkspace.title, resolved);
    }),
    [canExportWorkspace, activeWorkspaceId, activeWorkspace, resolved]
  );

  const handlePrint = useCallback(() => {
    setIsOpen(false);
    setTimeout(printDocument, 100);
  }, []);

  const handleShareUrl = useCallback(async () => {
    if (!effectiveContent) return;
    try {
      const { encodeMarkdownUrl, MAX_SHAREABLE_LENGTH } = await import('@/lib/sharing/url-share');
      if (effectiveContent.length > MAX_SHAREABLE_LENGTH) {
        showToast('File too large for URL sharing');
        return;
      }
      const url = await encodeMarkdownUrl(effectiveContent, activeFile?.filename);
      await navigator.clipboard.writeText(url);
      showToast('Share URL copied!');
    } catch (e) {
      console.error('Export error (Share URL):', e);
      showToast('Failed: Share URL');
    }
  }, [effectiveContent, activeFile]);

  if (!activeFile) return null;

  const isMenuItem = variant === 'menu-item';

  return (
    <div
      className={`export-menu-container${isMenuItem ? ' export-menu-container--inline' : ''}`}
      ref={menuRef}
    >
      {isMenuItem ? (
        <button
          className="toolbar-overflow-item"
          onClick={() => setIsOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={isOpen}
        >
          <Download size={16} /> Export…
        </button>
      ) : (
        <button
          className="toolbar-btn"
          onClick={() => setIsOpen((v) => !v)}
          title="Copy & Export"
        >
          <Download size={18} />
        </button>
      )}

      {isOpen && (
        <div className={`export-dropdown${loading ? ' is-busy' : ''}`}>
          {/* Busy banner: heavy exports (pptx, pdf, static site) take
              seconds — without this the menu looks inert and users
              re-click, firing the export twice (is-busy also blocks that). */}
          {loading && (
            <div className="export-busy" role="status">
              <span className="export-spinner" /> Working — {loading.replace(/^(Copied|Downloaded) /, '')}…
            </div>
          )}
          {/* Copy */}
          <div className="export-dropdown-section">
            <div className="export-dropdown-label">Copy</div>
            <button className="export-dropdown-item" onClick={handleCopyMarkdown}>
              <ClipboardCopy size={15} />
              <span>Copy as Markdown</span>
              <kbd className="export-kbd">Raw</kbd>
            </button>
            <button className="export-dropdown-item" onClick={handleCopyHtml}>
              <Copy size={15} />
              <span>Copy as HTML</span>
              <kbd className="export-kbd">Rich</kbd>
            </button>
            <button className="export-dropdown-item" onClick={handleCopyImage}>
              <Image size={15} />
              <span>Copy as Image</span>
              <kbd className="export-kbd">PNG</kbd>
            </button>
          </div>

          <div className="export-dropdown-divider" />

          {/* Export */}
          <div className="export-dropdown-section">
            <div className="export-dropdown-label">Export</div>
            <button className="export-dropdown-item" onClick={handleDownloadMd}>
              <FileText size={15} />
              <span>Download .md</span>
            </button>
            <button className="export-dropdown-item" onClick={handleDownloadHtml}>
              <Globe size={15} />
              <span>Download as HTML</span>
              <kbd className="export-kbd">Styled</kbd>
            </button>
            <button className="export-dropdown-item" onClick={handleDownloadPdf}>
              <FileText size={15} />
              <span>Download as PDF</span>
              {loading === 'Downloaded PDF' && <span className="export-spinner" />}
            </button>
            <button className="export-dropdown-item" onClick={handleDownloadDocx}>
              <FileSpreadsheet size={15} />
              <span>Download as Word</span>
              <kbd className="export-kbd">.docx</kbd>
            </button>
            <button className="export-dropdown-item" onClick={handleDownloadPptx}>
              <Presentation size={15} />
              <span>Download as PowerPoint</span>
              <kbd className="export-kbd">.pptx</kbd>
            </button>
            <button className="export-dropdown-item" onClick={handleDownloadPng}>
              <Image size={15} />
              <span>Download as PNG</span>
            </button>
            <button className="export-dropdown-item" onClick={handleDownloadSvg}>
              <Image size={15} />
              <span>Download as SVG</span>
            </button>
          </div>

          <div className="export-dropdown-divider" />

          {/* Convert */}
          <div className="export-dropdown-section">
            <div className="export-dropdown-label">Convert</div>
            <button className="export-dropdown-item" onClick={handleDownloadRst}>
              <FileCode size={15} />
              <span>Download as RST</span>
              <kbd className="export-kbd">reStructuredText</kbd>
            </button>
            <button className="export-dropdown-item" onClick={handleDownloadAdoc}>
              <FileCode size={15} />
              <span>Download as AsciiDoc</span>
              <kbd className="export-kbd">.adoc</kbd>
            </button>
          </div>

          {canExportWorkspace && (
            <>
              <div className="export-dropdown-divider" />

              {/* Workspace */}
              <div className="export-dropdown-section">
                <div className="export-dropdown-label">Workspace</div>
                <button className="export-dropdown-item" onClick={handleDownloadZip}>
                  <FileArchive size={15} />
                  <span>Download .zip</span>
                  <span className="export-badge">{activeWorkspace?.fileCount} files</span>
                </button>
                <button className="export-dropdown-item" onClick={handleDownloadSite}>
                  <LayoutDashboard size={15} />
                  <span>Export as Static Site</span>
                  <kbd className="export-kbd">HTML + Nav</kbd>
                </button>
              </div>
            </>
          )}

          <div className="export-dropdown-divider" />

          <button className="export-dropdown-item" onClick={handlePrint}>
            <Printer size={15} />
            <span>Print / Save as PDF</span>
          </button>

          <div className="export-dropdown-divider" />

          {/* Share */}
          <button className="export-dropdown-item" onClick={handleShareUrl}>
            <Link2 size={15} />
            <span>Share as URL</span>
            <kbd className="export-kbd">Link</kbd>
          </button>
        </div>
      )}

      {toast && (
        <div className={`export-toast${toast.startsWith('Failed') ? ' is-error' : ''}`} role="status">
          {toast.startsWith('Failed') ? <AlertCircle size={14} /> : <Check size={14} />}
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
