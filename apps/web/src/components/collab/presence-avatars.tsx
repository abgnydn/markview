// SPDX-License-Identifier: Apache-2.0

import { useCollabStore } from '@/stores/collab-store';
import { useWorkspaceStore } from '@/stores/workspace-store';

/**
 * PresenceAvatars (R19) — tiny italic-serif initials of every other
 * peer in the room, clustered above the ShareStatus pill in the
 * bottom-right. Each avatar uses the peer's chosen color; clicking
 * jumps your viewport to that peer's active file (if you have it).
 *
 * Renders nothing when not in a collab room or no peers connected.
 */
export function PresenceAvatars() {
  const isActive = useCollabStore((s) => s.isActive);
  const isHost = useCollabStore((s) => s.isHost);
  const peers = useCollabStore((s) => s.peers);
  const syncedFiles = useCollabStore((s) => s.syncedFiles);
  const setSyncedActiveFile = useCollabStore((s) => s.setSyncedActiveFile);
  const localFiles = useWorkspaceStore((s) => s.files);
  const setActiveFile = useWorkspaceStore((s) => s.setActiveFile);

  if (!isActive || peers.length === 0) return null;

  // getConnectedPeers already excludes self by clientID — filtering by
  // display name here would just hide other peers who share your name.
  const others = peers;

  // Following a peer means jumping to their file in the SHARED doc: for
  // guests that's the synced store; for the host the shared ids are their
  // own local file ids, so the workspace store works directly.
  const follow = (fileId: string) => {
    if (isHost) void setActiveFile(fileId);
    else setSyncedActiveFile(fileId);
  };
  // Only offer a jump when the peer's advertised file exists in the view
  // we're looking at (shared doc for guests, active workspace for host).
  const visibleIds = new Set((isHost ? localFiles : syncedFiles).map((f) => f.id));

  return (
    <div className="mv-presence-cluster" role="group" aria-label="Connected peers">
      {others.slice(0, 6).map((p) => {
        const initial = (p.name || '?').trim().charAt(0).toUpperCase() || '?';
        const canFollow = !!p.activeFileId && visibleIds.has(p.activeFileId);
        return (
          <button
            key={p.id}
            type="button"
            className="mv-presence-avatar"
            style={{
              ['--peer-color' as string]: p.color,
              borderColor: p.color,
              color: p.color,
            }}
            // The visible glyph is only an initial; expose the peer's name and
            // the follow action to assistive tech instead of relying on title
            // (which is ignored for the name once text content exists).
            aria-label={`${p.name}${canFollow ? ' — follow to their current file' : ''}`}
            title={`${p.name}${canFollow ? ' — click to follow' : ''}`}
            onClick={() => { if (canFollow && p.activeFileId) follow(p.activeFileId); }}
          >
            {initial}
          </button>
        );
      })}
      {others.length > 6 && (
        <span className="mv-presence-overflow" title={`+${others.length - 6} more peers`}>
          +{others.length - 6}
        </span>
      )}
    </div>
  );
}
