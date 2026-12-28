
import { useState, useEffect } from 'react';
import { Share2, Copy, Check, X } from 'lucide-react';
import { useCollabStore } from '@/stores/collab-store';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { useFocusReturn } from '@/hooks/use-focus-return';
import { useFocusTrap } from '@/hooks/use-focus-trap';
import '@/components/collab/collab.css';

export function ShareDialog({ onClose }: { onClose: () => void }) {
  useFocusReturn(true);
  const dialogRef = useFocusTrap<HTMLDivElement>(true);
  const { shareWorkspace, isActive, shareUrl, leaveSession, peers } = useCollabStore();
  const { activeWorkspaceId } = useWorkspaceStore();
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleShare = async () => {
    if (!activeWorkspaceId) return;
    setLoading(true);
    setError(null);
    try {
      await shareWorkspace(activeWorkspaceId);
    } catch (e) {
      // Without this, a failed WebRTC start just flips the button back
      // to "Start Sharing" with no explanation.
      setError(e instanceof Error ? e.message : 'Could not start the sharing session. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be unavailable (insecure context / permission denied);
      // say so instead of silently doing nothing.
      setError('Couldn’t copy the link — select it and copy it manually.');
    }
  };

  const handleStop = () => {
    leaveSession();
    onClose();
  };

  // Esc closes — JoinDialog already had this; ShareDialog didn't.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div className="collab-dialog-overlay" onClick={onClose}>
      <div className="collab-dialog" ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Share workspace" onClick={(e) => e.stopPropagation()}>
        <div className="collab-dialog-header">
          <Share2 size={18} />
          <span>Share Workspace</span>
          <button className="collab-dialog-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {!isActive ? (
          <div className="collab-dialog-body">
            <p className="collab-dialog-desc">
              Share your workspace via WebRTC peer-to-peer.
              A small signaling worker helps browsers find each other; documents
              transfer directly between peers.
            </p>
            <p className="collab-dialog-desc">
              People with the link <strong>join live and edit together</strong> —
              changes sync peer-to-peer and stay end-to-end encrypted.
            </p>
            <button
              className="collab-btn-primary"
              onClick={handleShare}
              disabled={loading || !activeWorkspaceId}
            >
              {loading ? 'Starting…' : 'Start Sharing'}
            </button>
            {error && <p className="collab-error" role="alert">{error}</p>}
          </div>
        ) : (
          <div className="collab-dialog-body">
            <p className="collab-dialog-desc">
              Your workspace is being shared. Send this link to collaborators:
            </p>
            <div className="collab-share-url-box">
              <code className="collab-share-url">{shareUrl}</code>
              <button className="collab-btn-icon" onClick={handleCopy} title="Copy link" aria-label="Copy link" autoFocus>
                {copied ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>
            <p className="collab-dialog-desc" aria-live="polite">
              {peers.length > 0
                ? `${peers.length} ${peers.length === 1 ? 'person' : 'people'} connected · end-to-end encrypted`
                : 'Waiting for someone to open the link… (the whole link matters — the part after # is the encryption key)'}
            </p>
            {error && <p className="collab-error" role="alert">{error}</p>}
            <button className="collab-btn-danger" onClick={handleStop}>
              Stop Sharing
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
