// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { Users, Copy, Check, Square, ChevronDown, Download, RotateCw, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { useCollabStore } from '@/stores/collab-store';

/**
 * ShareStatus — a single floating collab widget pinned to the bottom-right
 * of the viewport. Replaces the old top-of-viewport presence bar (which
 * fought the toolbar for vertical space) AND the sidebar-only share button
 * (which was hidden whenever the sidebar wasn't open).
 *
 * Collapsed: a small paper-card pill — pulsing violet dot + "Sharing · N".
 * Expanded: shows the share URL, peer avatars, and a Stop button.
 *
 * Inspired by Linear / Obsidian's bottom-right status widgets — keeps the
 * top chrome zen and reading-quiet.
 */
export function ShareStatus() {
  const isActive = useCollabStore((s) => s.isActive);
  const isHost = useCollabStore((s) => s.isHost);
  const peers = useCollabStore((s) => s.peers);
  const storeShareUrl = useCollabStore((s) => s.shareUrl);
  const localUserName = useCollabStore((s) => s.localUserName);
  const setLocalUserName = useCollabStore((s) => s.setLocalUserName);
  const leaveSession = useCollabStore((s) => s.leaveSession);
  const saveSessionCopy = useCollabStore((s) => s.saveSessionCopy);
  const reconnectSession = useCollabStore((s) => s.reconnectSession);
  const hostDisconnected = useCollabStore((s) => s.hostDisconnected);
  const followHost = useCollabStore((s) => s.followHost);
  const setFollowHost = useCollabStore((s) => s.setFollowHost);
  const roomId = useCollabStore((s) => s.roomId);

  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(localUserName);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [reconnecting, setReconnecting] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLButtonElement | null>(null);
  const nameButtonRef = useRef<HTMLButtonElement | null>(null);
  const returnFocusRef = useRef(false);
  const focusPanelRef = useRef(false);
  const restoreNameFocusRef = useRef(false);
  const saveResetRef = useRef<number | null>(null);

  // Reset the draft whenever the store name changes (e.g. user renamed
  // from another tab or load-from-localStorage finished).
  useEffect(() => { setNameDraft(localUserName); }, [localUserName]);

  // A new session starts with a fresh "Save a copy" button.
  useEffect(() => {
    setSaveState('idle');
    setReconnecting(false);
    if (saveResetRef.current !== null) {
      window.clearTimeout(saveResetRef.current);
      saveResetRef.current = null;
    }
  }, [roomId]);

  // When the host drops, open the card so "Save a copy" is one click away.
  // If the pill currently holds keyboard focus, carry it into the card as
  // the pill unmounts; otherwise leave focus where the user was.
  useEffect(() => {
    if (hostDisconnected && !isHost) {
      if (pillRef.current && document.activeElement === pillRef.current) {
        focusPanelRef.current = true;
      }
      setExpanded(true);
    }
  }, [hostDisconnected, isHost]);

  useEffect(() => () => {
    if (saveResetRef.current !== null) window.clearTimeout(saveResetRef.current);
  }, []);

  const handleSaveCopy = async () => {
    if (saveState === 'saving' || saveState === 'saved') return;
    setSaveState('saving');
    let ok = false;
    try {
      ok = await saveSessionCopy();
    } catch {
      ok = false;
    }
    if (!ok) {
      setSaveState('error');
      window.dispatchEvent(new CustomEvent('markview:toast', {
        detail: { message: 'Couldn’t save a local copy. Your shared files are still in this session — try again.' },
      }));
      return;
    }
    setSaveState('saved');
    if (saveResetRef.current !== null) window.clearTimeout(saveResetRef.current);
    saveResetRef.current = window.setTimeout(() => {
      saveResetRef.current = null;
      setSaveState('idle');
    }, 2200);
  };

  const handleReconnect = async () => {
    if (reconnecting) return;
    setReconnecting(true);
    try {
      await reconnectSession();
    } catch {
      /* the store reports failure via toast */
    } finally {
      setReconnecting(false);
    }
  };

  // Close on click outside; Escape collapses and hands focus back to the
  // pill so keyboard users have an exit that doesn't drop focus to <body>.
  useEffect(() => {
    if (!expanded) return;
    const onDown = (e: MouseEvent) => {
      if (cardRef.current && !cardRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      returnFocusRef.current = true;
      setExpanded(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [expanded]);

  // Focus the panel after a pill-initiated expand (the pill unmounts, so
  // focus would otherwise fall to <body>); auto-open on disconnect leaves
  // focus where the user was.
  useEffect(() => {
    if (expanded && focusPanelRef.current) {
      focusPanelRef.current = false;
      panelRef.current?.focus();
    }
  }, [expanded]);

  // Focus the pill once it has re-mounted after a keyboard collapse.
  useEffect(() => {
    if (!expanded && returnFocusRef.current) {
      returnFocusRef.current = false;
      pillRef.current?.focus();
    }
  }, [expanded]);

  // Keyboard commit/cancel of the inline name edit unmounts the input; return
  // focus to its display button instead of dropping to <body>.
  useEffect(() => {
    if (!editingName && restoreNameFocusRef.current) {
      restoreNameFocusRef.current = false;
      nameButtonRef.current?.focus();
    }
  }, [editingName]);

  const collapse = () => {
    returnFocusRef.current = true;
    setExpanded(false);
  };

  if (!isActive) return null;
  const peopleCount = peers.length + 1;
  // Screen readers get one participant summary; the initial circles and
  // visible count below are decorative duplicates of this same information.
  const peopleSummary = [`${localUserName} (you)`, ...peers.map((peer) => peer.name)].join(', ');
  // The store URL carries the #k room secret — rebuilding from roomId
  // alone hands out a link recipients can never decrypt.
  const shareUrl = storeShareUrl ?? '';
  // Guest-only: the collapsed pill keeps a visible cue that the guest's
  // view is tracking the host's active file (otherwise only the expanded
  // card's toggle shows it).
  const followingHost = !isHost && followHost;

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className={`collab-status${expanded ? ' collab-status-expanded' : ''}`} ref={cardRef}>
      {!expanded ? (
        <button
          ref={pillRef}
          className="collab-status-pill"
          onClick={() => {
            focusPanelRef.current = true;
            setExpanded(true);
          }}
          title={`${isHost ? 'Sharing' : 'Joined'}${followingHost ? ' — following the host’s file' : ''} — click to manage`}
          aria-label={`${isHost ? 'Sharing' : 'Joined'}${followingHost ? ' — following the host’s file' : ''} — ${peopleCount} ${peopleCount === 1 ? 'person' : 'people'} in session. Open session menu.`}
        >
          <span className="collab-status-dot" />
          <Users size={12} className="collab-status-icon" aria-hidden="true" />
          <span className="collab-status-text">
            {isHost ? 'Sharing' : 'Joined'}
          </span>
          {followingHost && (
            <span
              className="collab-status-following"
              title="Following the host’s file"
            >
              <Eye size={11} aria-hidden="true" />
            </span>
          )}
          <span className="collab-status-count">{peopleCount}</span>
        </button>
      ) : (
        <div className="collab-status-card" role="group" aria-label="Collaboration session" ref={panelRef} tabIndex={-1}>
          <div className="collab-status-card-header">
            <span className="collab-status-dot" />
            <span className="collab-status-card-title">
              {isHost ? 'Sharing this workspace' : 'Editing a shared workspace'}
            </span>
            <button
              className="collab-status-collapse"
              onClick={collapse}
              title="Collapse"
              aria-label="Collapse collaboration panel"
            >
              <ChevronDown size={14} aria-hidden="true" />
            </button>
          </div>

          {hostDisconnected && !isHost && (
            <>
              {/* The toast (role=status whisper) already announces the
                  disconnect; the notice repeats it visually. */}
              <p className="collab-status-notice">
                Host disconnected — you’re on the last-synced copy. Save a copy to keep it.
              </p>
              <button
                className="collab-status-reconnect"
                onClick={() => void handleReconnect()}
                disabled={reconnecting}
                title="Try to reconnect to the host"
              >
                <RotateCw size={11} />
                {reconnecting ? 'Reconnecting…' : 'Reconnect'}
              </button>
            </>
          )}

          {!isHost && (
            <button
              className="collab-status-follow"
              onClick={() => setFollowHost(!followHost)}
              aria-pressed={followHost}
              title={
                followHost
                  ? 'Stop following the host’s active file'
                  : 'Follow the host’s active file'
              }
            >
              {followHost ? (
                <Eye size={11} aria-hidden="true" />
              ) : (
                <EyeOff size={11} aria-hidden="true" />
              )}
              {followHost ? 'Following host' : 'Follow host'}
            </button>
          )}

          <div
            className="collab-status-people"
            role="group"
            aria-label={`${peopleCount} ${peopleCount === 1 ? 'person' : 'people'} in session: ${peopleSummary}`}
          >
            <div
              className="collab-status-avatar"
              aria-hidden="true"
              title={`${localUserName} (you)`}
              style={{ background: 'var(--zen-accent)' }}
            >
              {localUserName.charAt(0).toUpperCase()}
            </div>
            {peers.map((peer) => (
              <div
                key={peer.id}
                className="collab-status-avatar"
                aria-hidden="true"
                title={peer.name}
                style={{ background: peer.color }}
              >
                {peer.name.charAt(0).toUpperCase()}
              </div>
            ))}
            <span className="collab-status-people-label" aria-hidden="true">
              {peopleCount} {peopleCount === 1 ? 'person' : 'people'}
            </span>
          </div>

          {/* Your name — click to edit. Broadcasts to peers via awareness. */}
          <div className="collab-status-name-row">
            <span className="collab-status-name-label">You</span>
            {editingName ? (
              <input
                className="collab-status-name-input"
                autoFocus
                aria-label="Your name"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={() => {
                  // Blur usually means the user clicked elsewhere; don't
                  // yank focus back, only remember the committed value.
                  setLocalUserName(nameDraft);
                  setEditingName(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setLocalUserName(nameDraft);
                    restoreNameFocusRef.current = true;
                    setEditingName(false);
                  } else if (e.key === 'Escape') {
                    // Cancel the edit only — don't let the card's Escape
                    // handler collapse the whole panel.
                    e.stopPropagation();
                    setNameDraft(localUserName);
                    restoreNameFocusRef.current = true;
                    setEditingName(false);
                  }
                }}
                maxLength={40}
              />
            ) : (
              <button
                className="collab-status-name-display"
                ref={nameButtonRef}
                onClick={() => setEditingName(true)}
                title="Edit your name"
                aria-label={`Your name: ${localUserName}. Edit.`}
              >
                {localUserName}
              </button>
            )}
          </div>

          {shareUrl && (
            <div className="collab-status-url-row">
              <code className="collab-status-url" title={shareUrl}>
                {shareUrl}
              </code>
              <button
                className="collab-status-copy"
                onClick={handleCopy}
                title="Copy URL"
                aria-label={copied ? 'Share link copied' : 'Copy share link'}
              >
                {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
              </button>
            </div>
          )}

          <div className="collab-status-actions">
            {!isHost && (
              <button
                className="collab-status-save"
                onClick={() => void handleSaveCopy()}
                disabled={saveState === 'saving' || saveState === 'saved'}
                title={saveState === 'error'
                  ? 'Couldn’t save a copy — try again'
                  : 'Save the shared files as a local workspace'}
              >
                {saveState === 'saved'
                  ? <Check size={11} />
                  : saveState === 'error'
                    ? <AlertCircle size={11} />
                    : <Download size={11} />}
                {saveState === 'saved'
                  ? 'Saved'
                  : saveState === 'saving'
                    ? 'Saving…'
                    : saveState === 'error'
                      ? 'Retry save'
                      : 'Save a copy'}
              </button>
            )}
            <button
              className="collab-status-stop"
              onClick={() => {
                void leaveSession();
                setExpanded(false);
              }}
            >
              <Square size={11} fill="currentColor" />
              {isHost ? 'Stop sharing' : 'Leave session'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
