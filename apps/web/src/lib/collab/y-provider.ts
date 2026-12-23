
import * as Y from 'yjs';
import { WebrtcProvider } from 'y-webrtc';

// URL/id helpers live in room-url.ts (dependency-light so the landing
// page can import them without pulling yjs). Re-exported here for the
// existing import sites and tests.
export { generateRoomId, generateRoomSecret, getRoomIdFromUrl, getRoomSecretFromUrl, getShareUrl } from './room-url';

// Pure Y.Doc workspace helpers live in sync.ts (no provider import, so
// unit tests can use them without WebRTC). Re-exported for existing
// import sites.
export {
  populateYDoc,
  readFilesFromYDoc,
  readFileContent,
  readWorkspaceTitle,
  reconcileHostWorkspace,
} from './sync';
export type { SyncedFile, SharedFileInput } from './sync';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CollabSession {
  ydoc: Y.Doc;
  provider: WebrtcProvider;
  roomId: string;
  destroy: () => void;
}

// ---------------------------------------------------------------------------
// Room ID generation
// ---------------------------------------------------------------------------






// ---------------------------------------------------------------------------
// Provider creation
// ---------------------------------------------------------------------------

// y-webrtc connects to all servers in this list in parallel; the first
// one that finds a peer wins. Our own DO is the only entry — the public
// `signaling.yjs.dev` host was deprecated and now refuses connections,
// so listing it just produces noisy WebSocket errors in the console.
const SIGNALING_HOST = 'wss://markview-yjs.abgunaydin94.workers.dev';

/** Signaling endpoint for a room. The room id rides the PATH so the
 *  worker can route each room to its own Durable Object instead of
 *  funnelling every room in the world through one always-hot instance
 *  (one busy/abusive room used to degrade signaling for everyone).
 *  The id is already public in the share link's query string; the
 *  encrypting secret stays in the fragment and never leaves the browser. */
function signalingServers(roomId: string): string[] {
  return [`${SIGNALING_HOST}/r/${encodeURIComponent(roomId)}`];
}

// Explicit ICE config instead of simple-peer's defaults. STUN handles the
// ~85-90% of pairs where hole-punching works; the TURN slot is where a
// relay goes if/when connectivity complaints justify one (TURN relays the
// already-DTLS-encrypted stream, so content stays end-to-end encrypted —
// it would NOT weaken the privacy story).
const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  // { urls: 'turn:…', username: '…', credential: '…' },
];

/** Create a new Y.js doc + WebRTC provider for a room. `secret`, when
 *  present, becomes the y-webrtc room password: all signaling payloads
 *  (SDP offers/answers/ICE) are AES-encrypted with a key derived from it,
 *  so neither the signaling server nor a room-ID guesser can read or
 *  MITM the handshake. */
export function createProvider(roomId: string, secret?: string): CollabSession {
  const ydoc = new Y.Doc();

  const provider = new WebrtcProvider(roomId, ydoc, {
    signaling: signalingServers(roomId),
    password: secret ?? null,
    peerOpts: { config: { iceServers: ICE_SERVERS } },
  });

  return {
    ydoc,
    provider,
    roomId,
    destroy: () => {
      provider.destroy();
      ydoc.destroy();
    },
  };
}


