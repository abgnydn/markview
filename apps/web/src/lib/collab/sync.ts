// SPDX-License-Identifier: Apache-2.0

/**
 * Pure Y.Doc helpers for the shared workspace — no y-webrtc/provider
 * imports, so unit tests can exercise them directly and y-provider can
 * re-export them without moving the WebRTC stack anywhere new.
 */

import * as Y from 'yjs';

export interface SyncedFile {
  id: string;
  filename: string;
  displayName: string;
  order: number;
}

export interface SharedFileInput extends SyncedFile {
  content: string;
}

/** Load workspace files into a Y.js document (called by host) */
export function populateYDoc(
  ydoc: Y.Doc,
  workspaceTitle: string,
  files: SharedFileInput[],
): void {
  ydoc.transact(() => {
    // Workspace meta
    const meta = ydoc.getMap('meta');
    meta.set('title', workspaceTitle);
    meta.set('createdAt', Date.now());

    // File list (ordered metadata)
    const fileList = ydoc.getArray('files');
    for (const f of files) {
      const fileMap = new Y.Map();
      fileMap.set('id', f.id);
      fileMap.set('filename', f.filename);
      fileMap.set('displayName', f.displayName);
      fileMap.set('order', f.order);
      fileList.push([fileMap]);
    }

    // File contents (one Y.Text per file for collaborative editing)
    const contents = ydoc.getMap('contents');
    for (const f of files) {
      const ytext = new Y.Text();
      ytext.insert(0, f.content);
      contents.set(f.id, ytext);
    }
  });
}

/** Read current files from Y.Doc */
export function readFilesFromYDoc(ydoc: Y.Doc): SyncedFile[] {
  const fileList = ydoc.getArray('files');
  const result: SyncedFile[] = [];

  for (let i = 0; i < fileList.length; i++) {
    const fileMap = fileList.get(i) as Y.Map<unknown>;
    result.push({
      id: fileMap.get('id') as string,
      filename: fileMap.get('filename') as string,
      displayName: fileMap.get('displayName') as string,
      order: fileMap.get('order') as number,
    });
  }

  return result.sort((a, b) => a.order - b.order);
}

/** Read a file's content from Y.Doc */
export function readFileContent(ydoc: Y.Doc, fileId: string): string | null {
  const contents = ydoc.getMap('contents');
  const ytext = contents.get(fileId) as Y.Text | undefined;
  return ytext ? ytext.toString() : null;
}

/** Read workspace title from Y.Doc */
export function readWorkspaceTitle(ydoc: Y.Doc): string {
  const meta = ydoc.getMap('meta');
  return (meta.get('title') as string) || 'Shared Workspace';
}

/**
 * Reconcile the shared doc's title + file list with the host's current
 * workspace metadata. Called when the host's workspace store changes
 * during a session (add / delete / rename / reorder file, rename
 * workspace). Existing Y.Texts are never touched — they are the CRDT
 * source of truth for live edits — while files the host added get a fresh
 * Y.Text seeded from `newFileContents`, and files the host deleted lose
 * their Y.Text. Returns true when the doc changed.
 */
export function reconcileHostWorkspace(
  ydoc: Y.Doc,
  title: string,
  files: SyncedFile[],
  newFileContents: Map<string, string>,
): boolean {
  const meta = ydoc.getMap('meta');
  const fileList = ydoc.getArray('files');
  const contents = ydoc.getMap('contents');

  const titleChanged = ((meta.get('title') as string | undefined) ?? '') !== title;

  const currentIds = new Set<string>();
  let listMatches = fileList.length === files.length;
  for (let i = 0; i < fileList.length; i++) {
    const fileMap = fileList.get(i) as Y.Map<unknown>;
    const id = fileMap.get('id') as string;
    currentIds.add(id);
    if (!listMatches) continue;
    const want = files[i];
    if (
      !want ||
      want.id !== id ||
      fileMap.get('filename') !== want.filename ||
      fileMap.get('displayName') !== want.displayName ||
      fileMap.get('order') !== want.order
    ) {
      listMatches = false;
    }
  }
  const added = files.filter((f) => !currentIds.has(f.id));
  const removed = [...currentIds].filter((id) => !files.some((f) => f.id === id));
  const filesChanged = !listMatches || added.length > 0 || removed.length > 0;
  if (!titleChanged && !filesChanged) return false;

  ydoc.transact(() => {
    if (titleChanged) meta.set('title', title);
    if (!filesChanged) return;

    for (const id of removed) contents.delete(id);
    for (const f of added) {
      if (contents.has(f.id)) continue;
      const ytext = new Y.Text();
      ytext.insert(0, newFileContents.get(f.id) ?? '');
      contents.set(f.id, ytext);
    }

    // The host is the only writer of the file list, so rewriting it in
    // the host's order keeps rename/reorder/remove atomic for guests
    // (one observe callback) without CRDT merge complexity.
    if (fileList.length > 0) fileList.delete(0, fileList.length);
    for (const f of files) {
      const fileMap = new Y.Map();
      fileMap.set('id', f.id);
      fileMap.set('filename', f.filename);
      fileMap.set('displayName', f.displayName);
      fileMap.set('order', f.order);
      fileList.push([fileMap]);
    }
  });
  return true;
}
