
import { create } from 'zustand';
import {
  generateRoomId,
  generateRoomSecret,
  getRoomSecretFromUrl,
  getShareUrl,
} from '@/lib/collab/room-url';
import type { CollabSession, SyncedFile } from '@/lib/collab/y-provider';

// y-provider owns yjs + y-webrtc (~64 KB gz). It loads lazily inside the
// connect actions, so surfaces that merely subscribe to this store (the
// landing page, the viewer shell) never pay for the collab stack. `yp` is
// non-null whenever `_session` is — both are set together below.
// A value-position dynamic-import type: there is no static-import
// spelling that keeps the module lazy, so the rule is suppressed here.
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
type YProviderModule = typeof import('@/lib/collab/y-provider');
let yp: YProviderModule | null = null;
import {
  setLocalUser,
  setLocalActiveFile,
  getConnectedPeers,
  onAwarenessChange,
  type PeerInfo,
} from '@/lib/collab/awareness';
import type * as Y from 'yjs';
import type { Awareness } from 'y-protocols/awareness';
import { db } from '@/lib/storage/db';
import { useWorkspaceStore } from '@/stores/workspace-store';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface CollabState {
  // Session state
  isActive: boolean;
  isHost: boolean;
  isConnecting: boolean;
  /** Guest only: every peer dropped after joining (the host closed the tab
      or lost connection). The shared doc is frozen on the last-synced copy
      until a peer returns or the guest leaves. */
  hostDisconnected: boolean;
  /** Bumps (coalesced) when any shared file's content changes, so views
      that derive from multiple files (e.g. transclusions) can refresh even
      when the active file's own text is unchanged. */
  contentRevision: number;
  roomId: string | null;
  shareUrl: string | null;

  // Peer data
  peers: PeerInfo[];
  localUserName: string;

  // Synced workspace (for guests)
  syncedTitle: string | null;
  syncedFiles: SyncedFile[];
  syncedActiveFileId: string | null;
  syncedActiveFileContent: string | null;
  /** Guest only: keep following the host's active file in the shared
      workspace as they switch files. A manual guest file pick turns it
      off. */
  followHost: boolean;

  // Internal
  _session: CollabSession | null;
  _unsubAwareness: (() => void) | null;
  _unsubFiles: (() => void) | null;

  // Actions
  shareWorkspace: (workspaceId: string) => Promise<string>;
  joinRoom: (roomId: string, userName: string) => Promise<void>;
  leaveSession: () => void;
  setSyncedActiveFile: (fileId: string) => void;
  /** Guest: toggle following the host's active file. Enabling jumps to the
      host's current file right away when awareness knows it. */
  setFollowHost: (on: boolean) => void;
  /** Guest: persist the shared workspace (every shared file with its current
      CRDT content) as a local workspace, so the copy survives leaving the
      session or the host disconnecting. Returns true when it was saved. */
  saveSessionCopy: () => Promise<boolean>;
  /** Guest: retry the room connection after the host dropped (network blip,
      reload, sleep). Re-announces on signaling + BroadcastChannel with the
      same Y.Doc, so the last-synced copy stays intact. Resolves true once a
      peer is visible again, false after ~6s when still alone. */
  reconnectSession: () => Promise<boolean>;
  /** Rename the local user. Updates store + broadcasts via awareness so
      every peer's UI re-labels this user (cursor tag, avatar tooltip). */
  setLocalUserName: (name: string) => void;

  // CRDT accessors — used by the editor to bind CodeMirror to a Y.Text
  // for real-time collaborative editing.
  getYText: (fileId: string) => Y.Text | null;
  getAwareness: () => Awareness | null;
}

/** First save keeps the shared workspace's title; repeat saves of the same
    room get "(copy)", "(copy 2)", … instead of duplicate titles. */
function uniqueCopyTitle(title: string, existingTitles: string[]): string {
  const taken = new Set(existingTitles);
  if (!taken.has(title)) return title;
  if (!taken.has(`${title} (copy)`)) return `${title} (copy)`;
  let n = 2;
  while (taken.has(`${title} (copy ${n})`)) n += 1;
  return `${title} (copy ${n})`;
}

/** Toast helper for store-driven feedback (no-op outside the browser). */
function announceToast(message: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('markview:toast', { detail: { message } }));
  }
}

/** Pick the active file a guest should land on / follow: the host peer's
    advertised file when it exists in the shared doc, else any peer's (so
    links shared by a build that doesn't flag the host still work). */
function pickRoomActiveFile(peers: PeerInfo[], files: SyncedFile[]): string | null {
  const has = (id: string | null) => !!id && files.some((f) => f.id === id);
  const chosen = peers.find((p) => p.isHost && has(p.activeFileId))
    ?? peers.find((p) => has(p.activeFileId));
  return chosen?.activeFileId ?? null;
}

export const useCollabStore = create<CollabState>((set, get) => ({
  isActive: false,
  isHost: false,
  isConnecting: false,
  hostDisconnected: false,
  contentRevision: 0,
  roomId: null,
  shareUrl: null,
  peers: [],
  localUserName: (() => {
    try {
      return localStorage.getItem('markview:user-name') || 'Host';
    } catch {
      return 'Host';
    }
  })(),
  syncedTitle: null,
  syncedFiles: [],
  syncedActiveFileId: null,
  syncedActiveFileContent: null,
  followHost: false,
  _session: null,
  _unsubAwareness: null,
  _unsubFiles: null,

  // ---------- Host: Share Workspace ----------
  shareWorkspace: async (workspaceId: string) => {
    const y = (yp ??= await import('@/lib/collab/y-provider'));
    const { _session: existing, _unsubAwareness, _unsubFiles } = get();
    if (existing) {
      // Full teardown — destroy() alone leaves the old session's
      // pagehide/observeDeep handlers attached, and their late flush
      // can write a destroyed Y.Doc's (empty) text over real content.
      _unsubAwareness?.();
      _unsubFiles?.();
      existing.destroy();
    }

    const roomId = generateRoomId();
    // Per-room secret: encrypts all signaling (SDP/ICE) so neither the
    // signaling server nor a room-ID guesser can read or MITM the
    // handshake. It travels only in the share link's #fragment.
    const roomSecret = generateRoomSecret();
    const session = y.createProvider(roomId, roomSecret);

    // Load workspace files from IndexedDB
    const wsRecord = await db.workspaces.get(workspaceId);
    const dbFiles = await db.files
      .where('workspaceId')
      .equals(workspaceId)
      .sortBy('order');

    y.populateYDoc(
      session.ydoc,
      wsRecord?.title || 'Workspace',
      dbFiles.map((f) => ({
        id: f.id,
        filename: f.filename,
        displayName: f.displayName,
        content: f.content,
        order: f.order,
      }))
    );

    // Use the user's saved name (set via setLocalUserName) instead of
    // hardcoded "Host" so other peers see them by their real name. The
    // host flag lets guests' "Follow host" target this peer specifically.
    const hostName = get().localUserName || 'Host';
    setLocalUser(session.provider, hostName, null, true);

    // Broadcast the host's active file (now and on every switch) so
    // guests' "click to follow" has something to follow — guests already
    // do this via setSyncedActiveFile.
    const hostActiveId = useWorkspaceStore.getState().activeFileId;
    if (hostActiveId) setLocalActiveFile(session.provider, hostActiveId);
    // Switching files reloads the reader from IndexedDB (setActiveFile),
    // where the host's own collab edits lag behind the Y.Text — the
    // mirror-to-db flush is debounced 800ms. Re-apply the live shared
    // content right after the switch commits so the host never lands on a
    // stale snapshot (clicking the already-open file hits this too).
    const hostContents = session.ydoc.getMap('contents');
    const unsubHostActive = useWorkspaceStore.subscribe((state, prev) => {
      if (state.activeFileId && state.activeFileId !== prev.activeFileId) {
        setLocalActiveFile(session.provider, state.activeFileId);
        const yText = hostContents.get(state.activeFileId) as Y.Text | undefined;
        if (yText) {
          const live = yText.toString();
          const current = useWorkspaceStore.getState();
          if (current.activeFileId === state.activeFileId && current.activeFileContent !== live) {
            useWorkspaceStore.setState({ activeFileContent: live });
          }
        }
      }
    });

    // Subscribe to awareness changes. Tell the host when someone joins or
    // leaves — the pill count changing by itself is easy to miss while
    // reading. Peers are tracked by id so a guest renaming themselves only
    // updates the stored name (no re-announce); reconnects legitimately
    // announce leave + join. Events in the same awareness tick are
    // coalesced into one toast: the whisper shows a single message, so
    // separate toasts would just replace each other instantly.
    const knownPeers = new Map<number, string>();
    const unsubAwareness = onAwarenessChange(session.provider, (peers) => {
      const joined: string[] = [];
      const left: string[] = [];
      for (const peer of peers) {
        const known = knownPeers.get(peer.id);
        if (known === undefined) {
          knownPeers.set(peer.id, peer.name);
          joined.push(peer.name);
        } else if (known !== peer.name) {
          knownPeers.set(peer.id, peer.name);
        }
      }
      for (const [id, name] of [...knownPeers]) {
        if (!peers.some((peer) => peer.id === id)) {
          knownPeers.delete(id);
          left.push(name);
        }
      }
      const parts: string[] = [];
      if (joined.length > 0) parts.push(`${joined.join(', ')} joined the session.`);
      if (left.length > 0) parts.push(`${left.join(', ')} left the session.`);
      if (parts.length > 0) announceToast(parts.join(' '));
      set({ peers });
    });

    // Mirror the host's collaborative edits back to IndexedDB. The editor
    // binds CodeMirror directly to each file's Y.Text, but nothing else
    // persists those edits — so without this the host's own work is lost
    // when the session ends or the tab closes. Debounced per file, and
    // flushed eagerly on teardown / pagehide / tab hidden so nothing in
    // flight is dropped or lost if a backgrounded tab is evicted.
    const contents = session.ydoc.getMap('contents');
    const dirty = new Set<string>();
    let flushTimer: number | null = null;
    let revisionTimer: number | null = null;
    const bumpContentRevision = () => {
      if (revisionTimer !== null) return;
      revisionTimer = window.setTimeout(() => {
        revisionTimer = null;
        set((state) => ({ contentRevision: state.contentRevision + 1 }));
      }, 120) as unknown as number;
    };
    const flushDirty = () => {
      if (flushTimer !== null) { clearTimeout(flushTimer); flushTimer = null; }
      for (const fileId of dirty) {
        const yText = contents.get(fileId) as Y.Text | undefined;
        if (yText) {
          const text = yText.toString();
          db.files.update(fileId, { content: text })
            .catch((err) => console.warn('[collab] failed to persist host edit', err));
          // Keep the host's reader view live too: the viewer/TOC render
          // from workspace-store's activeFileContent, which nothing else
          // updates during a session — without this the host keeps seeing
          // pre-session text while (and after) peers edit the open file.
          if (useWorkspaceStore.getState().activeFileId === fileId) {
            useWorkspaceStore.setState({ activeFileContent: text });
          }
        }
      }
      dirty.clear();
    };
    const contentHandler = (events: Array<Y.YEvent<Y.AbstractType<unknown>>>) => {
      for (const ev of events) {
        const fileId = ev.path[0];
        if (typeof fileId === 'string') dirty.add(fileId);
      }
      if (flushTimer === null) flushTimer = window.setTimeout(flushDirty, 800) as unknown as number;
      bumpContentRevision();
    };
    contents.observeDeep(contentHandler);

    // Mirror the host's file list + workspace title into the room so
    // guests follow adds / deletes / renames / reorders and title renames
    // live — populateYDoc only ran once at share time. Store changes from
    // a different workspace are ignored: the shared doc keeps the snapshot
    // of the workspace that was shared.
    let disposed = false;
    let lastSig = '';
    let reconciling = false;
    let reconcilePending = false;
    const reconcileShared = async () => {
      if (disposed) return;
      if (reconciling) { reconcilePending = true; return; }
      reconciling = true;
      try {
        do {
          reconcilePending = false;
          const ws = useWorkspaceStore.getState();
          if (disposed || ws.activeWorkspaceId !== workspaceId) continue;
          const title = ws.workspaces.find((w) => w.id === workspaceId)?.title
            ?? wsRecord?.title
            ?? 'Workspace';
          const desired = [...ws.files]
            .sort((a, b) => a.order - b.order)
            .map((f) => ({
              id: f.id,
              filename: f.filename,
              displayName: f.displayName,
              order: f.order,
            }));
          const sig = JSON.stringify([title, desired]);
          if (sig === lastSig) continue;
          // Only read IndexedDB content for files not yet in the shared doc.
          const contentsMap = session.ydoc.getMap('contents');
          const newContents = new Map<string, string>();
          for (const f of desired) {
            if (contentsMap.has(f.id)) continue;
            const dbFile = await db.files.get(f.id);
            newContents.set(f.id, dbFile?.content ?? '');
          }
          if (disposed) return;
          y.reconcileHostWorkspace(session.ydoc, title, desired, newContents);
          lastSig = sig;
        } while (reconcilePending);
      } catch (err) {
        console.warn('[collab] failed to sync workspace changes', err);
      } finally {
        reconciling = false;
      }
    };
    const unsubWorkspace = useWorkspaceStore.subscribe(() => { void reconcileShared(); });

    const onPageHide = () => flushDirty();
    window.addEventListener('pagehide', onPageHide);
    // Backgrounded tabs can be evicted without a pagehide; flush as soon as
    // the document is hidden while IndexedDB is still writable.
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushDirty();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    const unsubFiles = () => {
      disposed = true;
      unsubWorkspace();
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      contents.unobserveDeep(contentHandler);
      if (revisionTimer !== null) { clearTimeout(revisionTimer); revisionTimer = null; }
      unsubHostActive();
      flushDirty();
    };

    const shareUrl = getShareUrl(roomId, roomSecret);

    set({
      isActive: true,
      isHost: true,
      isConnecting: false,
      hostDisconnected: false,
      contentRevision: 0,
      followHost: false,
      roomId,
      shareUrl,
      localUserName: hostName,
      _session: session,
      _unsubAwareness: unsubAwareness,
      _unsubFiles: unsubFiles,
    });

    return shareUrl;
  },

  // ---------- Guest: Join Room ----------
  joinRoom: async (roomId: string, userName: string) => {
    // One join attempt at a time: repeated Enter/double-click before React
    // paints Connecting… must not spin up duplicate providers (the previous
    // one would leak and show as a second guest).
    if (get().isConnecting) return;
    set({ isConnecting: true });
    let y: YProviderModule;
    try {
      y = (yp ??= await import('@/lib/collab/y-provider'));
    } catch (err) {
      set({ isConnecting: false });
      throw err;
    }
    const { _session: existing, _unsubAwareness, _unsubFiles } = get();
    if (existing) {
      _unsubAwareness?.();
      _unsubFiles?.();
      existing.destroy();
    }

    // The room secret rides the link's #fragment (never sent to a server);
    // it decrypts the room's signaling. Old links without one still work.
    let session: CollabSession;
    try {
      session = y.createProvider(roomId, getRoomSecretFromUrl() ?? undefined);
    } catch (err) {
      // Without this, a failed provider start leaves isConnecting true and
      // the Join button stuck on "Connecting…" forever.
      set({ isConnecting: false });
      throw err;
    }

    // A host workspace with zero files is valid (the guest UI even has an
    // empty state for it), so "the shared doc arrived" is workspace metadata
    // presence, not a non-empty file list. populateYDoc always writes the
    // meta title/createdAt in the same transaction as the file list.
    const hasWorkspaceData = () => {
      if (y.readFilesFromYDoc(session.ydoc).length > 0) return true;
      const meta = session.ydoc.getMap('meta');
      return meta.has('title') || meta.has('createdAt');
    };

    // Wait for initial sync (Y.js syncs very fast for small docs)
    await new Promise<void>((resolve) => {
      // Check if we already have data
      if (hasWorkspaceData()) {
        resolve();
        return;
      }
      // Wait for the first update
      let settled = false;
      const handler = () => {
        if (settled) return;
        if (hasWorkspaceData()) {
          settled = true;
          session.ydoc.off('update', handler);
          clearTimeout(timer);
          resolve();
        }
      };
      // Timeout after 10s
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        session.ydoc.off('update', handler);
        resolve();
      }, 10000);
      session.ydoc.on('update', handler);
    });

    // Nothing arrived: the host is offline, the room is stale, or P2P is
    // blocked between the two networks. FAIL here — "joining" into an
    // empty ghost workspace is a dead end that just looks broken.
    if (!hasWorkspaceData()) {
      session.destroy();
      set({ isConnecting: false });
      throw new Error('room-empty');
    }

    setLocalUser(session.provider, userName);

    const title = y.readWorkspaceTitle(session.ydoc);
    const files = y.readFilesFromYDoc(session.ydoc);
    const firstFile = files.length > 0 ? files[0] : null;
    const firstContent = firstFile
      ? y.readFileContent(session.ydoc, firstFile.id)
      : null;

    const initialFileId = firstFile?.id ?? null;

    // If awareness already arrived during the sync wait (y-webrtc hands
    // out awareness alongside doc sync), start on the host's current file
    // right away — the subscription below only sees later changes.
    const peersAtJoin = getConnectedPeers(session.provider);
    const hostActiveAtJoin = pickRoomActiveFile(peersAtJoin, files);
    const startFileId = hostActiveAtJoin ?? initialFileId;
    const startContent = hostActiveAtJoin
      ? y.readFileContent(session.ydoc, hostActiveAtJoin)
      : firstContent;
    if (hostActiveAtJoin) setLocalActiveFile(session.provider, hostActiveAtJoin);

    // Subscribe to awareness. If every peer disappears after we saw at
    // least one, the host closed the tab or lost connection — say so,
    // otherwise the doc silently freezes and looks live but dead.
    // Also land the guest on the host's current file: the first time a
    // peer's awareness carries an active file that exists in the shared
    // doc, follow it — unless the guest already switched files by hand
    // (then their choice wins and we never yank them again).
    let sawPeers = peersAtJoin.length > 0;
    let autoFollowed = hostActiveAtJoin !== null;
    const unsubAwareness = onAwarenessChange(session.provider, (peers) => {
      if (peers.length > 0) {
        sawPeers = true;
        // The host (or any peer) is back — clear a previous drop notice and
        // confirm the recovery once (covers both y-webrtc auto-recover and
        // the Reconnect button, which waits on this same flag).
        if (get().hostDisconnected) {
          set({ hostDisconnected: false });
          announceToast('Reconnected to the host.');
        }
        if (!autoFollowed) {
          const current = get();
          const target = pickRoomActiveFile(peers, current.syncedFiles);
          if (target) {
            autoFollowed = true;
            const stillOnDefault =
              current.syncedActiveFileId == null || current.syncedActiveFileId === initialFileId;
            if (stillOnDefault && target !== current.syncedActiveFileId) {
              set({
                syncedActiveFileId: target,
                syncedActiveFileContent: y.readFileContent(session.ydoc, target),
              });
              setLocalActiveFile(session.provider, target);
            }
          }
        }
        // Guest "Follow host": while enabled, track the host's active file
        // whenever awareness says it changed. A manual guest file pick
        // turns it off (setSyncedActiveFile); the one-time landing above is
        // unaffected.
        const followState = get();
        if (followState.followHost && !followState.isHost) {
          const hostTarget = pickRoomActiveFile(peers, followState.syncedFiles);
          if (hostTarget && hostTarget !== followState.syncedActiveFileId) {
            set({
              syncedActiveFileId: hostTarget,
              syncedActiveFileContent: y.readFileContent(session.ydoc, hostTarget),
            });
            setLocalActiveFile(session.provider, hostTarget);
          }
        }
      } else if (sawPeers && get().isActive && !get().isHost) {
        sawPeers = false; // announce once per drop
        set({ hostDisconnected: true });
        announceToast('Host disconnected — you are on the last-synced copy. Use “Save a copy” to keep this version.');
      }
      set({ peers });
    });

    // Subscribe to file list changes
    const fileList = session.ydoc.getArray('files');
    const fileHandler = () => {
      const updated = y.readFilesFromYDoc(session.ydoc);
      const { syncedActiveFileId } = get();
      // Host deleted the file we were reading: fall back to the first
      // shared file instead of leaving the guest on a blank pane.
      if (syncedActiveFileId && !updated.some((f) => f.id === syncedActiveFileId)) {
        const next = updated[0] ?? null;
        set({
          syncedFiles: updated,
          syncedActiveFileId: next?.id ?? null,
          syncedActiveFileContent: next ? y.readFileContent(session.ydoc, next.id) : null,
        });
        setLocalActiveFile(session.provider, next?.id ?? null);
      } else if (!syncedActiveFileId && updated.length > 0) {
        // The guest joined an empty shared workspace and the host just added
        // its first file: open it rather than staying on the empty state.
        const next = updated[0];
        set({
          syncedFiles: updated,
          syncedActiveFileId: next.id,
          syncedActiveFileContent: y.readFileContent(session.ydoc, next.id),
        });
        setLocalActiveFile(session.provider, next.id);
      } else {
        set({ syncedFiles: updated });
      }
    };
    fileList.observe(fileHandler);

    // Host renames of the workspace title arrive on the meta map.
    const meta = session.ydoc.getMap('meta');
    const metaHandler = () => {
      const next = y.readWorkspaceTitle(session.ydoc);
      if (next !== get().syncedTitle) set({ syncedTitle: next });
    };
    meta.observe(metaHandler);

    // Subscribe to content changes. Every keystroke in a peer's editor is
    // one Yjs update, and re-rendering the whole reader per keystroke is
    // wasted work (the markdown worker would supersede its own previous
    // render). Coalesce bursts into one reader refresh per 120ms; the
    // shared doc stays authoritative and file switches read it directly.
    const contents = session.ydoc.getMap('contents');
    let contentTimer: ReturnType<typeof setTimeout> | null = null;
    const refreshActiveContent = () => {
      contentTimer = null;
      const { syncedActiveFileId, syncedActiveFileContent, contentRevision } = get();
      if (!syncedActiveFileId) return;
      const content = y.readFileContent(session.ydoc, syncedActiveFileId);
      if (content !== syncedActiveFileContent) {
        set({ syncedActiveFileContent: content, contentRevision: contentRevision + 1 });
      } else {
        // A non-active shared file changed (e.g. an embedded note): bump the
        // revision so transclusion-aware views re-expand live content.
        set({ contentRevision: contentRevision + 1 });
      }
    };
    const contentHandler = () => {
      if (contentTimer !== null) return;
      contentTimer = setTimeout(refreshActiveContent, 120);
    };
    contents.observeDeep(contentHandler);

    set({
      isActive: true,
      isHost: false,
      isConnecting: false,
      hostDisconnected: false,
      contentRevision: 0,
      followHost: false,
      roomId,
      // Keep the #k secret in the guest's copyable URL — without it a
      // re-shared link joins a room nobody can decrypt.
      shareUrl: getShareUrl(roomId, getRoomSecretFromUrl() ?? undefined),
      localUserName: userName,
      syncedTitle: title,
      syncedFiles: files,
      syncedActiveFileId: startFileId,
      syncedActiveFileContent: startContent,
      peers: peersAtJoin,
      _session: session,
      _unsubAwareness: unsubAwareness,
      _unsubFiles: () => {
        if (contentTimer !== null) clearTimeout(contentTimer);
        contentTimer = null;
        fileList.unobserve(fileHandler);
        meta.unobserve(metaHandler);
        contents.unobserveDeep(contentHandler);
      },
    });
  },

  // ---------- Leave Session ----------
  leaveSession: () => {
    const { _session, _unsubAwareness, _unsubFiles } = get();
    if (_unsubAwareness) _unsubAwareness();
    if (_unsubFiles) _unsubFiles();
    if (_session) _session.destroy();

    set({
      isActive: false,
      isHost: false,
      isConnecting: false,
      hostDisconnected: false,
      contentRevision: 0,
      followHost: false,
      roomId: null,
      shareUrl: null,
      peers: [],
      syncedTitle: null,
      syncedFiles: [],
      syncedActiveFileId: null,
      syncedActiveFileContent: null,
      _session: null,
      _unsubAwareness: null,
      _unsubFiles: null,
    });

    // Drop ?room= and #k from the URL — otherwise the join dialog
    // immediately re-opens for the room the user just left, and a
    // reload re-joins it.
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('room') || url.hash) {
        url.searchParams.delete('room');
        url.hash = '';
        window.history.replaceState(null, '', `${url.pathname}${url.search}`);
      }
    }
  },

  // ---------- Guest: Switch File ----------
  setSyncedActiveFile: (fileId: string) => {
    const { _session, syncedFiles } = get();
    if (!_session || !yp) return;
    // Ignore stale/foreign file ids (e.g. a peer advertising a file from a
    // different workspace) instead of blanking the shared view.
    if (!syncedFiles.some((f) => f.id === fileId)) return;

    const content = yp.readFileContent(_session.ydoc, fileId);
    set({
      syncedActiveFileId: fileId,
      syncedActiveFileContent: content,
      // A manual guest pick wins over following the host.
      followHost: false,
    });

    setLocalActiveFile(_session.provider, fileId);
  },

  // ---------- Guest: Follow the Host's Active File ----------
  setFollowHost: (on: boolean) => {
    const { _session, isHost, peers, syncedFiles, syncedActiveFileId } = get();
    if (!_session || isHost) return;
    if (!on) {
      set({ followHost: false });
      return;
    }
    set({ followHost: true });
    // Jump to where the host is right now (if awareness already told us).
    const hostTarget = pickRoomActiveFile(peers, syncedFiles);
    if (hostTarget && hostTarget !== syncedActiveFileId) {
      set({
        syncedActiveFileId: hostTarget,
        syncedActiveFileContent: yp ? yp.readFileContent(_session.ydoc, hostTarget) : null,
      });
      if (yp) setLocalActiveFile(_session.provider, hostTarget);
    }
  },

  // ---------- Guest: Save a Local Copy ----------
  saveSessionCopy: async () => {
    const { _session, syncedTitle } = get();
    if (!_session || !yp) return false;
    const files = yp.readFilesFromYDoc(_session.ydoc);
    if (files.length === 0) return false;
    const sharedTitle =
      yp.readWorkspaceTitle(_session.ydoc).trim() || syncedTitle?.trim() || 'Shared workspace';
    // First save keeps the shared title; saving the same room again gets a
    // numbered "(copy)" suffix instead of silently creating duplicates.
    const existingTitles = useWorkspaceStore.getState().workspaces.map((w) => w.title);
    const title = uniqueCopyTitle(sharedTitle, existingTitles);
    const inputs = files.map((f) => ({
      filename: f.filename,
      displayName: f.displayName,
      order: f.order,
      content: yp!.readFileContent(_session.ydoc, f.id) ?? '',
    }));
    await useWorkspaceStore.getState().createWorkspace(title, inputs);
    announceToast(`Saved a copy of “${title}” to your workspaces.`);
    return true;
  },

  // ---------- Guest: Reconnect After a Drop ----------
  reconnectSession: async () => {
    const { _session, isActive, isHost, hostDisconnected, localUserName, syncedActiveFileId } = get();
    if (!_session || !isActive || isHost) return false;
    if (!hostDisconnected) return true; // a peer is already visible
    const { provider } = _session;
    try {
      provider.disconnect();
      provider.connect();
    } catch {
      return false;
    }
    // disconnect() clears our awareness state; put the user (and active
    // file) back so the host sees us again as soon as the link returns.
    if (yp) {
      setLocalUser(provider, localUserName);
      setLocalActiveFile(provider, syncedActiveFileId);
    }
    const deadline = Date.now() + 6000;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      const current = get();
      if (!current.isActive || current.isHost) return false;
      if (!current.hostDisconnected) return true;
    }
    announceToast('Still can’t reach the host — you’re on the last-synced copy. Save a copy to keep it.');
    return false;
  },

  // ---------- CRDT accessors for the editor ----------
  getYText: (fileId: string) => {
    const { _session } = get();
    if (!_session) return null;
    const contents = _session.ydoc.getMap('contents');
    const yText = contents.get(fileId);
    return (yText as Y.Text | undefined) ?? null;
  },

  getAwareness: () => {
    const { _session } = get();
    return _session ? (_session.provider.awareness as Awareness) : null;
  },

  setLocalUserName: (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set({ localUserName: trimmed });
    // Persist for next session — keyed locally, never sent anywhere.
    try {
      localStorage.setItem('markview:user-name', trimmed);
    } catch {
      /* ignore */
    }
    // If a session is live, broadcast the new name immediately so every
    // peer's UI re-labels the cursor + avatar tag.
    const { _session, syncedActiveFileId, isHost } = get();
    if (_session) {
      // Hosts broadcast their active file from the local workspace store
      // (syncedActiveFileId is guest-only and always null for a host) — a
      // rename must not clear the host's activeFileId from awareness, or
      // guests' Follow-host loses its target until the host next switches.
      const activeFileId = isHost
        ? useWorkspaceStore.getState().activeFileId
        : syncedActiveFileId;
      setLocalUser(_session.provider, trimmed, activeFileId, isHost);
    }
  },
}));
