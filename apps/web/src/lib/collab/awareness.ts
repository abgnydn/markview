
import type { WebrtcProvider } from 'y-webrtc';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PeerInfo {
  id: number;
  name: string;
  color: string;
  activeFileId: string | null;
  /** True for the peer that is sharing the workspace (host). Guests can
      claim this in their awareness state; it only drives UI affordances
      like "Follow host", never authorization. */
  isHost: boolean;
}

interface AwarenessUserState {
  user?: {
    name?: string;
    color?: string;
    activeFileId?: string | null;
    host?: boolean;
  };
}

// Curated palette for peer colors
const PEER_COLORS = [
  '#818cf8', // indigo
  '#34d399', // emerald
  '#f472b6', // pink
  '#fbbf24', // amber
  '#60a5fa', // blue
  '#a78bfa', // violet
  '#fb923c', // orange
  '#2dd4bf', // teal
];

// ---------------------------------------------------------------------------
// Awareness helpers
// ---------------------------------------------------------------------------

/** Set local user info in the awareness protocol */
export function setLocalUser(
  provider: WebrtcProvider,
  name: string,
  activeFileId: string | null = null,
  host = false
): void {
  const awareness = provider.awareness;
  const clientId = awareness.clientID;
  const color = PEER_COLORS[clientId % PEER_COLORS.length];

  awareness.setLocalStateField('user', {
    name,
    color,
    activeFileId,
    ...(host ? { host: true } : {}),
  });
}

/** Update which file the local user is viewing */
export function setLocalActiveFile(
  provider: WebrtcProvider,
  activeFileId: string | null
): void {
  const awareness = provider.awareness;
  const current = awareness.getLocalState() as AwarenessUserState | null;
  if (current?.user) {
    awareness.setLocalStateField('user', {
      ...(current.user as Record<string, unknown>),
      activeFileId,
    });
  }
}

/** Get all connected peers (excluding self) */
export function getConnectedPeers(provider: WebrtcProvider): PeerInfo[] {
  const awareness = provider.awareness;
  const localId = awareness.clientID;
  const peers: PeerInfo[] = [];

  awareness.getStates().forEach((rawState, clientId) => {
    if (clientId === localId) return;
    const state = rawState as AwarenessUserState;
    if (!state.user) return;

    peers.push({
      id: clientId,
      name: state.user.name || 'Anonymous',
      color: state.user.color || PEER_COLORS[clientId % PEER_COLORS.length],
      activeFileId: state.user.activeFileId || null,
      isHost: state.user.host === true,
    });
  });

  return peers;
}

/** Subscribe to awareness changes (peers joining/leaving, file changes).
 *  Awareness also fires for every remote cursor move (y-codemirror writes
 *  the `cursor` field into awareness on each selection change), so the raw
 *  event runs at typing frequency. Only notify when the peer list itself
 *  (id/name/color/active file) changed — presence UI then re-renders per
 *  peer change instead of per remote keystroke. */
export function onAwarenessChange(
  provider: WebrtcProvider,
  callback: (peers: PeerInfo[]) => void
): () => void {
  // null (not '') so the first event always notifies — an empty peer list
  // must still reach the caller when the host was already present at join
  // and then dropped before any peer-list change event arrived.
  let lastKey: string | null = null;
  const handler = () => {
    const peers = getConnectedPeers(provider);
    const key = peers
      .map((p) => `${p.id}|${p.name}|${p.color}|${p.activeFileId ?? ''}|${p.isHost ? 'h' : ''}`)
      .join('\n');
    if (key === lastKey) return;
    lastKey = key;
    callback(peers);
  };
  provider.awareness.on('change', handler);
  return () => provider.awareness.off('change', handler);
}
