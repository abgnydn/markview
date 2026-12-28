
import { useEffect, useRef, useState } from 'react';
import { Users, X } from 'lucide-react';
import { useCollabStore } from '@/stores/collab-store';
import { useFocusReturn } from '@/hooks/use-focus-return';
import { useFocusTrap } from '@/hooks/use-focus-trap';
import '@/components/collab/collab.css';

export function JoinDialog({ roomId, onClose }: { roomId: string; onClose: () => void }) {
  useFocusReturn(true);
  const dialogRef = useFocusTrap<HTMLDivElement>(true);
  const { joinRoom, isConnecting } = useCollabStore();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Escape dismisses, matching every other dialog in the app.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Enter in the name field stays live while the button is disabled once
  // isConnecting propagates; guard synchronously so a repeated Enter can't
  // start a second concurrent join before React re-renders.
  const joiningRef = useRef(false);
  const handleJoin = async () => {
    if (joiningRef.current) return;
    joiningRef.current = true;
    const userName = name.trim() || 'Guest';
    setError(null);
    try {
      await joinRoom(roomId, userName);
    } catch {
      setError('Couldn’t reach the host — they may have stopped sharing, or a firewall on either side is blocking the peer-to-peer connection.');
    } finally {
      joiningRef.current = false;
    }
  };

  return (
    <div className="collab-dialog-overlay" onClick={onClose}>
      <div className="collab-dialog" ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Join session" onClick={(e) => e.stopPropagation()}>
        <div className="collab-dialog-header">
          <Users size={18} />
          <span>Join Session</span>
          <button className="collab-dialog-close" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="collab-dialog-body">
          <p className="collab-dialog-desc">
            You&apos;ve been invited to edit a shared workspace.
            Enter your name to join.
          </p>
          <input
            className="collab-input"
            type="text"
            placeholder="Your name (optional)"
            aria-label="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleJoin()}
            autoFocus
          />
          {error && <p className="collab-error" role="alert">{error}</p>}
          <button
            className="collab-btn-primary"
            onClick={handleJoin}
            disabled={isConnecting}
          >
            {isConnecting ? 'Connecting…' : 'Join'}
          </button>
        </div>
      </div>
    </div>
  );
}
