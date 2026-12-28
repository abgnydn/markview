
import React, { useState, useMemo, useRef, useCallback } from 'react';
import { FileText, Trash2, ChevronRight, ChevronDown, Folder, FolderOpen, Share2, GripVertical, Sun, Moon, Monitor } from 'lucide-react';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { useCollabStore } from '@/stores/collab-store';
import { useThemeStore } from '@/stores/theme-store';
import { THEME_PRESETS } from '@/lib/themes/presets';
import { ShareDialog } from '@/components/collab/share-dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import '@/components/collab/collab.css';

// Atmosphere / audio / time-of-day controls used to live in this file
// as an <AtmosphereControls /> footer. They moved to the floating
// AtmosphereDots component (bottom-left of the viewport) so the
// sidebar stays a focused file-list surface. See
// components/atmosphere/atmosphere-dots.tsx.

interface TreeNode {
  name: string;
  path: string;
  isFolder: boolean;
  fileId?: string;
  children: TreeNode[];
}

function buildTree(files: { id: string; filename: string; displayName: string }[]): TreeNode[] {
  const root: TreeNode[] = [];

  for (const file of files) {
    const parts = file.filename.split('/');
    let current = root;

    for (let i = 0; i < parts.length; i++) {
      const name = parts[i];
      const isLast = i === parts.length - 1;
      const path = parts.slice(0, i + 1).join('/');

      const existing = current.find((n) => n.name === name && n.isFolder === !isLast);
      if (existing) {
        current = existing.children;
      } else {
        const node: TreeNode = {
          name: isLast ? (file.displayName || name) : name,
          path,
          isFolder: !isLast,
          fileId: isLast ? file.id : undefined,
          children: [],
        };
        current.push(node);
        current = node.children;
      }
    }
  }

  // Sort: folders first, then alphabetical
  const sortNodes = (nodes: TreeNode[]): TreeNode[] => {
    return nodes.sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      return a.name.localeCompare(b.name);
    }).map((n) => ({ ...n, children: sortNodes(n.children) }));
  };

  return sortNodes(root);
}

function TreeItem({
  node,
  depth,
  activeFileId,
  onSelect,
  onRemove,
  readOnly,
}: {
  node: TreeNode;
  depth: number;
  activeFileId: string | null;
  onSelect: (fileId: string) => void;
  onRemove?: (fileId: string) => void;
  readOnly: boolean;
}) {
  const [isOpen, setIsOpen] = useState(true);

  if (node.isFolder) {
    return (
      <div className="tree-folder">
        <div
          className="sidebar-item sidebar-folder-item"
          style={{ paddingLeft: `${12 + depth * 16}px` }}
          onClick={() => setIsOpen((v) => !v)}
          role="button"
          tabIndex={0}
          aria-expanded={isOpen}
          onKeyDown={(e) => {
            // Folders were keyboard-dead — files nested in them were
            // unreachable without a mouse.
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setIsOpen((v) => !v); }
          }}
        >
          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          {isOpen ? <FolderOpen size={14} className="sidebar-item-icon folder-icon" /> : <Folder size={14} className="sidebar-item-icon folder-icon" />}
          <span className="sidebar-item-name">{node.name}</span>
        </div>
        {isOpen && (
          <div className="tree-children">
            {node.children.map((child) => (
              <TreeItem
                key={child.path}
                node={child}
                depth={depth + 1}
                activeFileId={activeFileId}
                onSelect={onSelect}
                onRemove={onRemove}
                readOnly={readOnly}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`sidebar-item ${activeFileId === node.fileId ? 'sidebar-item-active' : ''}`}
      style={{ paddingLeft: `${12 + depth * 16}px` }}
      onClick={() => node.fileId && onSelect(node.fileId)}
      title={node.path}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && node.fileId) { e.preventDefault(); onSelect(node.fileId); } }}
      // Tree leaves carry the same rich payload as flat rows, so files in
      // imported repos (which always render as trees) can be dragged onto
      // a workspace tab too. Intra-tree reorder stays unsupported — order
      // inside a tree comes from the path structure.
      draggable={!readOnly && !!node.fileId}
      onDragStart={(e) => {
        if (!readOnly && node.fileId) e.dataTransfer.setData('application/x-markview-file', node.fileId);
      }}
    >
      <FileText size={14} className="sidebar-item-icon" />
      <span className="sidebar-item-name">{node.name}</span>
      {!readOnly && (
        <button
          className="sidebar-item-remove"
          onClick={(e) => {
            e.stopPropagation();
            if (node.fileId) onRemove?.(node.fileId);
          }}
          title="Remove file"
        >
          <Trash2 size={12} />
        </button>
      )}
    </div>
  );
}

export function Sidebar({ onFileSelect, className }: { onFileSelect?: () => void; className?: string }) {
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const localFiles = useWorkspaceStore((s) => s.files);
  const localActiveFileId = useWorkspaceStore((s) => s.activeFileId);
  const setActiveFile = useWorkspaceStore((s) => s.setActiveFile);
  const removeFile = useWorkspaceStore((s) => s.removeFile);
  const renameFile = useWorkspaceStore((s) => s.renameFile);
  const renameWorkspace = useWorkspaceStore((s) => s.renameWorkspace);
  const reorderFiles = useWorkspaceStore((s) => s.reorderFiles);
  const collabIsActive = useCollabStore((s) => s.isActive);
  const collabIsHost = useCollabStore((s) => s.isHost);
  const syncedFiles = useCollabStore((s) => s.syncedFiles);
  const syncedTitle = useCollabStore((s) => s.syncedTitle);
  const syncedActiveFileId = useCollabStore((s) => s.syncedActiveFileId);
  const setSyncedActiveFile = useCollabStore((s) => s.setSyncedActiveFile);

  // Guests browse the SHARED workspace: its files come from the Y.Doc,
  // and selection routes through the synced store — the local workspace
  // store knows nothing about shared file ids. Without this a guest is
  // stuck on whichever file the session opened with.
  const isGuestMode = collabIsActive && !collabIsHost;
  const files = isGuestMode
    ? syncedFiles.map((f) => ({ ...f, displayName: f.displayName || f.filename.replace(/\.md$/i, ''), size: 0 }))
    : localFiles;
  const activeFileId = isGuestMode ? syncedActiveFileId : localActiveFileId;
  const selectFile = useCallback((id: string) => {
    if (isGuestMode) setSyncedActiveFile(id);
    else void setActiveFile(id);
  }, [isGuestMode, setSyncedActiveFile, setActiveFile]);
  const [showShareDialog, setShowShareDialog] = useState(false);
  // Deleting a file is irreversible (content + snapshots + embeddings) —
  // gate it behind the same ConfirmDialog that workspace-close uses.
  const [fileToRemove, setFileToRemove] = useState<string | null>(null);
  // Inline rename — double-click a file row or the workspace title. Files
  // could never be renamed before, and a single-workspace user had no
  // rename affordance at all (the tabs bar hides itself below 2).
  const [editingFileId, setEditingFileId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const commitFileRename = () => {
    if (editingFileId && draftName.trim()) void renameFile(editingFileId, draftName);
    setEditingFileId(null);
  };
  const commitTitleRename = () => {
    if (editingTitle !== null && activeWorkspaceId && draftName.trim()) {
      void renameWorkspace(activeWorkspaceId, draftName.trim());
    }
    setEditingTitle(null);
  };
  const { mode, setMode, colorScheme, setColorScheme } = useThemeStore();

  // Drag state
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const dragCounter = useRef(0);

  const activeWorkspace = workspaces.find((ws) => ws.id === activeWorkspaceId);
  // Guests have no local workspace — their title and file list come from
  // the shared Y.Doc. Guarding the whole sidebar on the local active
  // workspace used to return null for a guest on a fresh browser, hiding
  // every shared file (and the wrong title when they did have one).
  const sidebarTitle = isGuestMode
    ? (syncedTitle || 'Shared workspace')
    : (activeWorkspace?.title || '');

  const tree = useMemo(() => buildTree(files), [files]);

  // Check if we have nested paths at all
  const hasNesting = useMemo(() => files.some((f) => f.filename.includes('/')), [files]);

  const handleDragStart = useCallback((e: React.DragEvent, index: number) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    // Plain-text payload = the source index (used by intra-sidebar reorder).
    e.dataTransfer.setData('application/x-markview-file-index', String(index));
    // Rich payload = the file id (used by workspace tabs to drop the file
    // into a different workspace). A separate MIME type means cross-target
    // drops can recognize "this is a markview file" without confusing the
    // intra-list reorder logic.
    const file = files[index];
    if (file) {
      e.dataTransfer.setData('application/x-markview-file', file.id);
    }
    if (e.currentTarget instanceof HTMLElement) {
      e.currentTarget.style.opacity = '0.5';
    }
  }, [files]);

  const handleDragEnd = useCallback((e: React.DragEvent) => {
    setDragIndex(null);
    setDropIndex(null);
    dragCounter.current = 0;
    if (e.currentTarget instanceof HTMLElement) {
      e.currentTarget.style.opacity = '1';
    }
  }, []);

  const handleDragEnter = useCallback((index: number) => {
    dragCounter.current++;
    setDropIndex(index);
  }, []);

  const handleDragLeave = useCallback(() => {
    dragCounter.current--;
    if (dragCounter.current <= 0) {
      setDropIndex(null);
      dragCounter.current = 0;
    }
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const handleDrop = useCallback((e: React.DragEvent, toIndex: number) => {
    e.preventDefault();
    const fromIndex = parseInt(e.dataTransfer.getData('application/x-markview-file-index'), 10);
    if (!isNaN(fromIndex) && fromIndex !== toIndex) {
      reorderFiles(fromIndex, toIndex);
    }
    setDragIndex(null);
    setDropIndex(null);
    dragCounter.current = 0;
  }, [reorderFiles]);

  if (!isGuestMode && !activeWorkspace) return null;

  return (
    <>
    <aside className={`sidebar ${className || ''}`}>
      <div className="sidebar-header">
        {editingTitle !== null && !isGuestMode ? (
          <input
            className="sidebar-title sidebar-rename-input"
            value={draftName}
            autoFocus
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitTitleRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTitleRename();
              if (e.key === 'Escape') setEditingTitle(null);
            }}
          />
        ) : (
          <h2
            className="sidebar-title"
            title={isGuestMode ? sidebarTitle : 'Double-click to rename'}
            onDoubleClick={() => {
              if (isGuestMode || !activeWorkspace) return;
              setDraftName(activeWorkspace.title);
              setEditingTitle(activeWorkspace.title);
            }}
          >{sidebarTitle}</h2>
        )}
        {/* Guests manage the session they joined through the floating
            ShareStatus pill; "Start Sharing" would target a local workspace
            they don't have. */}
        {!isGuestMode && (
          <button
            className={`collab-share-btn ${collabIsActive ? 'collab-sharing' : ''}`}
            onClick={() => setShowShareDialog(true)}
            title={collabIsActive ? 'Sharing — click to manage' : 'Share workspace'}
          >
            <Share2 size={12} />
            {collabIsActive ? 'Sharing' : 'Share'}
          </button>
        )}
      </div>
      <nav className="sidebar-nav">
        {hasNesting ? (
          // Nested file tree — no drag reorder for tree structure
          tree.map((node) => (
            <TreeItem
              key={node.path}
              node={node}
              depth={0}
              activeFileId={activeFileId}
              onSelect={(id) => { selectFile(id); onFileSelect?.(); }}
              onRemove={isGuestMode ? undefined : setFileToRemove}
              readOnly={isGuestMode}
            />
          ))
        ) : (
          // Flat list — draggable for reorder
          files.map((file, index) => (
            <div
              key={file.id}
              className={`sidebar-item sidebar-item-draggable ${activeFileId === file.id ? 'sidebar-item-active' : ''} ${dragIndex === index ? 'sidebar-item-dragging' : ''} ${dropIndex === index && dragIndex !== index ? 'sidebar-item-drop-target' : ''}`}
              onClick={() => { selectFile(file.id); onFileSelect?.(); }}
              title={file.filename}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectFile(file.id); } }}
              draggable={!isGuestMode}
              onDragStart={(e) => handleDragStart(e, index)}
              onDragEnd={handleDragEnd}
              onDragEnter={() => handleDragEnter(index)}
              onDragLeave={handleDragLeave}
              onDragOver={handleDragOver}
              onDrop={(e) => handleDrop(e, index)}
            >
              <span className="sidebar-drag-handle" onMouseDown={(e) => e.stopPropagation()}>
                <GripVertical size={12} />
              </span>
              <FileText size={14} className="sidebar-item-icon" />
              {editingFileId === file.id ? (
                <input
                  className="sidebar-rename-input"
                  value={draftName}
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitFileRename}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') commitFileRename();
                    if (e.key === 'Escape') setEditingFileId(null);
                  }}
                />
              ) : (
                <span
                  className="sidebar-item-name"
                  onDoubleClick={(e) => {
                    if (isGuestMode) return;
                    e.stopPropagation();
                    setDraftName(file.displayName || file.filename);
                    setEditingFileId(file.id);
                  }}
                >{file.displayName || file.filename}</span>
              )}
              {!isGuestMode && <button
                className="sidebar-item-remove"
                onClick={(e) => {
                  e.stopPropagation();
                  setFileToRemove(file.id);
                }}
                title="Remove file"
              >
                <Trash2 size={12} />
              </button>}
            </div>
          ))
        )}
      </nav>

      {/* Inline settings (hidden on desktop via css or just acting as footer settings) */}
      <div className="sidebar-mobile-settings mobile-only" style={{ paddingTop: 20, paddingBottom: 24, borderTop: '1px solid var(--border-muted)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, padding: '0 16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Appearance</span>
            <div style={{ display: 'flex', gap: 4, background: 'var(--bg-elevated)', padding: 4, borderRadius: 8, border: '1px solid var(--border-muted)' }}>
              {['light', 'dark', 'system'].map((m) => {
                const ItemIcon = m === 'dark' ? Moon : m === 'light' ? Sun : Monitor;
                return (
                  <button key={m} onClick={() => setMode(m as 'dark' | 'light' | 'system')} style={{ padding: '6px 12px', borderRadius: 4, background: mode === m ? 'var(--bg-hover)' : 'transparent', color: mode === m ? 'var(--text-primary)' : 'var(--text-muted)', border: 'none', cursor: 'pointer' }} title={m}>
                    <ItemIcon size={14} />
                  </button>
                );
              })}
            </div>
          </div>
          
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Theme</span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: 140 }}>
              {THEME_PRESETS.map((preset) => (
                <button key={preset.id} onClick={() => setColorScheme(preset.id)} style={{ width: 24, height: 24, borderRadius: '50%', background: `linear-gradient(135deg, ${preset.dark['--bg-primary'] || '#0d1117'} 50%, ${preset.dark['--accent-blue'] || '#58a6ff'} 50%)`, border: colorScheme === preset.id ? '2px solid var(--text-primary)' : '2px solid transparent', boxShadow: '0 0 0 1px var(--border-muted)', cursor: 'pointer' }} title={preset.name} />
              ))}
            </div>
          </div>

          {/* Atmosphere controls live in their own component above this
              mobile-only block so desktop users see them too. */}
        </div>
      </div>
    </aside>
    {!isGuestMode && showShareDialog && <ShareDialog onClose={() => setShowShareDialog(false)} />}
    <ConfirmDialog
      isOpen={fileToRemove !== null}
      title="Delete file"
      description={`Delete "${files.find((f) => f.id === fileToRemove)?.displayName ?? 'this file'}"? Its content, snapshots, and search index are removed permanently.`}
      confirmText="Delete file"
      tone="danger"
      onConfirm={() => {
        if (fileToRemove) void removeFile(fileToRemove);
        setFileToRemove(null);
      }}
      onCancel={() => setFileToRemove(null)}
    />
    </>
  );
}

