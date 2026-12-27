import React from 'react';
import { UserPlus } from 'lucide-react';
import type { PeerIdentity } from '../services/roomProtocol';

interface RoomNoticesProps {
  requests: PeerIdentity[];
  onApprove: (peerId: string) => void;
  onReject: (peerId: string) => void;
  /** Texto mientras el invitado espera; null cuando no espera nada. */
  waiting: string | null;
  onCancelWaiting: () => void;
}

/** Avisos de la sala que deben verse aunque el panel esté cerrado o no haya ningún documento abierto. */
export const RoomNotices: React.FC<RoomNoticesProps> = ({ requests, onApprove, onReject, waiting, onCancelWaiting }) => (
  <div
    role="region"
    aria-label="Avisos de la sala"
    aria-live="polite"
    className="touch-area fixed inset-x-4 top-20 z-[70] flex flex-col items-center gap-2 pointer-events-none"
  >
    {requests.map((r) => (
      <div
        key={r.peerId}
        className="floating anim-rise pointer-events-auto w-full max-w-md p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center gap-3"
      >
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <UserPlus className="w-5 h-5 mt-0.5 shrink-0 text-app-accent" />
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-app-text break-words">{r.userName} quiere entrar</p>
            <p className="text-xs text-app-sec">Recibirá el documento y podrá editarlo.</p>
          </div>
        </div>
        <div className="flex gap-2 justify-end">
          <button type="button" className="btn btn-secondary" onClick={() => onReject(r.peerId)}>
            Rechazar
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onApprove(r.peerId)}>
            Dejar entrar
          </button>
        </div>
      </div>
    ))}
    {waiting && (
      <div className="floating anim-rise pointer-events-auto w-full max-w-md p-4 rounded-2xl flex items-center gap-3">
        <span className="w-4 h-4 shrink-0 rounded-full border-2 border-app-accent border-t-transparent animate-spin" />
        <p className="flex-1 text-sm text-app-text">{waiting}</p>
        <button type="button" className="btn btn-secondary" onClick={onCancelWaiting}>
          Cancelar
        </button>
      </div>
    )}
  </div>
);
