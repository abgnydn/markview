
import React, { useState, useRef, useEffect } from 'react';
import { Search, FolderOpen, Plus, Clock, BookOpen, Presentation, Columns2, Edit3, FileCode2, Menu, MoreVertical, Palette, Trash2, Sparkles, FilePlus, Upload, RefreshCw } from 'lucide-react';
import { isTauri } from '@/lib/tauri/tauri-bridge';
import { useThemeStore } from '@/stores/theme-store';
import { FONT_SIZE_MAX, FONT_SIZE_MIN } from '@/stores/theme-store';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { useCollabStore } from '@/stores/collab-store';
import { ExportMenu } from './export-menu';
import { THEME_PRESETS } from '@/lib/themes/presets';

interface ToolbarProps {
  onSearchOpen?: () => void;
  onAddFiles?: () => void;
  onNewFile?: () => void;
  readingStats?: { words: number; minutes: number } | null;
  onTogglePresentation?: () => void;
  onToggleSplitView?: () => void;
  onToggleDiffView?: () => void;
  onToggleEditor?: () => void;
  onOpenFileBrowser?: () => void;
  onOpenAiChat?: () => void;
  onGoHome?: () => void;
  onToggleSidebar?: () => void;
  exportDoc?: { filename: string; content: string } | null;
}

export function Toolbar({ onAddFiles, onNewFile, readingStats, onTogglePresentation, onToggleSplitView, onToggleDiffView, onToggleEditor, onOpenFileBrowser, onOpenAiChat, onGoHome, onToggleSidebar, exportDoc = null }: ToolbarProps) {
  const fontSize = useThemeStore((s) => s.fontSize);
  const increaseFontSize = useThemeStore((s) => s.increaseFontSize);
  const decreaseFontSize = useThemeStore((s) => s.decreaseFontSize);
  const resetFontSize = useThemeStore((s) => s.resetFontSize);
  const colorScheme = useThemeStore((s) => s.colorScheme);
  const setColorScheme = useThemeStore((s) => s.setColorScheme);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const deleteWorkspace = useWorkspaceStore((s) => s.deleteWorkspace);
  const focusMode = useThemeStore((s) => s.focusMode);

  const collabIsActive = useCollabStore((s) => s.isActive);
  const collabIsHost = useCollabStore((s) => s.isHost);
  const syncedTitle = useCollabStore((s) => s.syncedTitle);

  const isGuest = collabIsActive && !collabIsHost;
  const activeWorkspace = workspaces.find((ws) => ws.id === activeWorkspaceId);
  // Guests keep shared-session actions even if they also have an unrelated
  // local workspace (e.g. after "Save a copy"). Local-workspace actions stay
  // hidden in guest mode to avoid mutating/exposing the wrong workspace.
  const showLocalWorkspaceActions = !!activeWorkspace && !isGuest;
  const displayTitle = isGuest
    ? syncedTitle
    : (activeWorkspace?.title ?? null);
  const hasGuestActions = isGuest && (onToggleEditor != null || onTogglePresentation != null);

  const [showOverflow, setShowOverflow] = useState(false);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const overflowRef = useRef<HTMLDivElement>(null);
  const themePickerRef = useRef<HTMLDivElement>(null);
  const addMenuRef = useRef<HTMLDivElement>(null);

  // Close overflow menu on click outside
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (overflowRef.current && !overflowRef.current.contains(e.target as Node)) {
        setShowOverflow(false);
      }
      if (themePickerRef.current && !themePickerRef.current.contains(e.target as Node)) {
        setShowThemePicker(false);
      }
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setShowAddMenu(false);
      }
    };
    // Esc closes whichever dropdown is open and hands focus back to its
    // trigger button — they previously only closed on outside mousedown,
    // stranding keyboard users inside an open menu.
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const restore = (ref: React.RefObject<HTMLDivElement | null>) =>
        ref.current?.querySelector<HTMLButtonElement>('button[aria-expanded], button')?.focus();
      if (showOverflow) { e.preventDefault(); e.stopPropagation(); setShowOverflow(false); restore(overflowRef); }
      else if (showThemePicker) { e.preventDefault(); e.stopPropagation(); setShowThemePicker(false); restore(themePickerRef); }
      else if (showAddMenu) { e.preventDefault(); e.stopPropagation(); setShowAddMenu(false); restore(addMenuRef); }
    };
    if (showOverflow || showThemePicker || showAddMenu) {
      document.addEventListener('mousedown', handleClick);
      window.addEventListener('keydown', handleKey, true);
    }
    return () => {
      document.removeEventListener('mousedown', handleClick);
      window.removeEventListener('keydown', handleKey, true);
    };
  }, [showOverflow, showThemePicker, showAddMenu]);


  const handleClearAll = () => {
    setShowClearConfirm(true);
  };

  return (
    <>
      <header className="toolbar">
      <div className="toolbar-left">
        {onToggleSidebar && (
          <button
            className="toolbar-btn toolbar-hamburger"
            onClick={onToggleSidebar}
            title="Toggle sidebar"
            aria-label="Toggle sidebar"
          >
            <Menu size={20} />
          </button>
        )}
        <button className="toolbar-home-btn" onClick={onGoHome} title="Back to home" aria-label="Back to home">
          <span className="toolbar-mark" aria-hidden="true"><span className="toolbar-mark-m">M</span></span>
          <h1 className="toolbar-brand">MarkView</h1>
        </button>
        {displayTitle && (
          <span className="toolbar-workspace-name">{displayTitle}</span>
        )}
        {readingStats && (
          <div className="toolbar-reading-stats">
            <span className="toolbar-stat">
              <Clock size={12} />
              {readingStats.minutes} min read
            </span>
            <span className="toolbar-stat">
              <BookOpen size={12} />
              {readingStats.words.toLocaleString()} words
            </span>
            {focusMode && (
              <span className="toolbar-focus-badge">Focus</span>
            )}
          </div>
        )}
      </div>

      <div className="toolbar-right">
        {(showLocalWorkspaceActions || hasGuestActions) && (
          <>
            {/* Primary actions — always visible */}
            {(showLocalWorkspaceActions || isGuest) && (
              <button
                className="toolbar-btn"
                onClick={() => {
                  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
                }}
                title="Search (⌘K)"
                data-keyhint="⌘K"
              >
                <Search size={18} />
              </button>
            )}
            <button
              className="toolbar-btn toolbar-desktop-only"
              onClick={onTogglePresentation}
              title="Presentation mode (P)"
              data-keyhint="P"
            >
              <Presentation size={18} />
            </button>
            {showLocalWorkspaceActions && (
              <div className="toolbar-theme-picker-container toolbar-desktop-only" ref={addMenuRef}>
                <button
                  className="toolbar-btn"
                  onClick={() => setShowAddMenu((v) => !v)}
                  title="Add a document"
                >
                  <Plus size={18} />
                </button>
                {showAddMenu && (
                  <div className="toolbar-theme-picker">
                    <div className="theme-picker-header">Add document</div>
                    <button
                      className="theme-picker-item"
                      onClick={() => { setShowAddMenu(false); onNewFile?.(); }}
                    >
                      <FilePlus size={15} />
                      <span className="theme-picker-name">New file</span>
                    </button>
                    <button
                      className="theme-picker-item"
                      onClick={() => { setShowAddMenu(false); onAddFiles?.(); }}
                    >
                      <Upload size={15} />
                      <span className="theme-picker-name">Upload .md…</span>
                    </button>
                  </div>
                )}
              </div>
            )}
            {showLocalWorkspaceActions && onOpenAiChat && (
              <button
                className="toolbar-btn toolbar-ai-btn"
                onClick={onOpenAiChat}
                title="Chat with this workspace (⌘J)"
              >
                <Sparkles size={18} />
              </button>
            )}

            {/* "More" menu — secondary actions live here on every screen. On
                mobile, the primary actions above fold in too (mobile-group). */}
            <div className="toolbar-overflow-container" ref={overflowRef}>
              <button
                className="toolbar-btn toolbar-overflow-btn"
                onClick={() => setShowOverflow(!showOverflow)}
                title="More actions"
                aria-label="More actions"
                aria-haspopup="menu"
                aria-expanded={showOverflow}
              >
                <MoreVertical size={18} />
              </button>
              {showOverflow && (
                <div className="toolbar-overflow-menu">
                  {/* Primary actions are standalone buttons on desktop; they
                      collapse into the menu on mobile. */}
                  <div className="toolbar-mobile-group">
                    <button className="toolbar-overflow-item" onClick={() => { onTogglePresentation?.(); setShowOverflow(false); }}>
                      <Presentation size={16} /> Presentation
                    </button>
                    {onNewFile && (
                      <button className="toolbar-overflow-item" onClick={() => { onNewFile(); setShowOverflow(false); }}>
                        <FilePlus size={16} /> New file
                      </button>
                    )}
                    {onAddFiles && (
                      <button className="toolbar-overflow-item" onClick={() => { onAddFiles(); setShowOverflow(false); }}>
                        <Upload size={16} /> Upload .md…
                      </button>
                    )}
                    {/* Text size lives inline on desktop; on touch the inline
                        control is hidden, so the ⋮ menu carries it. */}
                    <div className="toolbar-overflow-font">
                      <span>Text size</span>
                      <span className="toolbar-font-size">
                        <button className="toolbar-font-btn" onClick={decreaseFontSize} disabled={fontSize <= FONT_SIZE_MIN} aria-label="Decrease text size">A−</button>
                        <span className="toolbar-font-value">{fontSize}px</span>
                        <button className="toolbar-font-btn" onClick={increaseFontSize} disabled={fontSize >= FONT_SIZE_MAX} aria-label="Increase text size">A+</button>
                        <button className="toolbar-font-btn" onClick={resetFontSize} aria-label="Reset text size">↺</button>
                      </span>
                    </div>
                    <hr className="toolbar-overflow-sep" />
                  </div>

                  {onToggleEditor && (
                    <button className="toolbar-overflow-item" data-keyhint="E" onClick={() => { onToggleEditor(); setShowOverflow(false); }}>
                      <Edit3 size={16} /> Edit file
                    </button>
                  )}
                  {!isGuest && showLocalWorkspaceActions && onToggleSplitView && (
                    <button className="toolbar-overflow-item" onClick={() => { onToggleSplitView(); setShowOverflow(false); }}>
                      <Columns2 size={16} /> Split view
                    </button>
                  )}
                  {!isGuest && showLocalWorkspaceActions && onToggleDiffView && (
                    <button className="toolbar-overflow-item" onClick={() => { onToggleDiffView(); setShowOverflow(false); }}>
                      <FileCode2 size={16} /> Compare diff
                    </button>
                  )}
                  {(showLocalWorkspaceActions || (isGuest && exportDoc)) && (
                    <ExportMenu variant="menu-item" sharedDoc={isGuest ? exportDoc : null} />
                  )}
                  {!isGuest && showLocalWorkspaceActions && onOpenFileBrowser && (
                    <button className="toolbar-overflow-item" onClick={() => { onOpenFileBrowser(); setShowOverflow(false); }}>
                      <FolderOpen size={16} /> Browse files
                    </button>
                  )}
                  {/* Desktop only, and only on click — the app never checks
                      for updates on its own (see lib/tauri/update-check). */}
                  {isTauri() && (
                    <button
                      className="toolbar-overflow-item"
                      onClick={() => {
                        setShowOverflow(false);
                        void import('@/lib/tauri/update-check').then((m) => m.checkForUpdates());
                      }}
                    >
                      <RefreshCw size={16} /> Check for updates
                    </button>
                  )}
                  {!isGuest && showLocalWorkspaceActions && (
                    <>
                      <hr className="toolbar-overflow-sep" />
                      <button className="toolbar-overflow-item toolbar-overflow-item-danger" onClick={() => { handleClearAll(); setShowOverflow(false); }}>
                        <Trash2 size={16} /> Clear all
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {/* Theme picker */}
        <div className="toolbar-theme-picker-container toolbar-desktop-only" ref={themePickerRef}>
          <button
            className="toolbar-btn toolbar-theme-picker-btn"
            onClick={() => setShowThemePicker(!showThemePicker)}
            title="Color scheme"
          >
            <Palette size={18} />
          </button>
          {showThemePicker && (
            <div className="toolbar-theme-picker">
              <div className="theme-picker-header">Color Scheme</div>
              {THEME_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  className={`theme-picker-item ${colorScheme === preset.id ? 'theme-picker-active' : ''}`}
                  onClick={() => {
                    setColorScheme(preset.id);
                    setShowThemePicker(false);
                  }}
                >
                  <span className="theme-picker-swatch" style={{
                    background: `linear-gradient(135deg, ${preset.dark['--bg-primary'] || '#0d1117'} 50%, ${preset.dark['--accent-blue'] || '#58a6ff'} 50%)`,
                  }} />
                  <span className="theme-picker-name">{preset.emoji} {preset.name}</span>
                  {colorScheme === preset.id && <span className="theme-picker-check">✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Text size (⌘/Ctrl +/−): the controls the toolbar readout always
            implied. The readout used to show a size that nothing could
            change and that zen.css ignored anyway. */}
        <span className="toolbar-font-size toolbar-desktop-only">
          <button className="toolbar-font-btn" onClick={decreaseFontSize} disabled={fontSize <= FONT_SIZE_MIN} title="Smaller text (⌘−)" aria-label="Decrease text size">A−</button>
          <span className="toolbar-font-value" title="Text size (⌘+ / ⌘−, ⌘0 to reset)">{fontSize}px</span>
          <button className="toolbar-font-btn" onClick={increaseFontSize} disabled={fontSize >= FONT_SIZE_MAX} title="Bigger text (⌘+)" aria-label="Increase text size">A+</button>
        </span>
      </div>
      </header>
      <ConfirmDialog
        isOpen={showClearConfirm}
        title="Clear all workspaces"
        description="Permanently remove every workspace from your browser cache. This can't be undone."
        confirmText="Clear all"
        cancelText="Cancel"
        tone="danger"
        onConfirm={() => {
          // Sequential — parallel deletes race each other's post-delete
          // switchWorkspace and can resurrect a deleted workspace id.
          void (async () => {
            for (const ws of workspaces) await deleteWorkspace(ws.id);
            if (onGoHome) onGoHome();
          })();
          setShowClearConfirm(false);
          setShowOverflow(false);
        }}
        onCancel={() => setShowClearConfirm(false)}
      />
    </>
  );
}
