import React, { useState } from 'react';
import {
  Copy,
  LogOut,
  Navigation,
  Radio,
  Send,
  Share2,
  Users,
} from 'lucide-react';
import { CollabChatMessage, PeerPresence } from '../services/p2pCollab';

interface P2PCollabPanelProps {
  isConnected: boolean;
  roomCode: string;
  statusText: string;
  userName: string;
  userColor: string;
  onChangeUserName: (name: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onBroadcastMyPage: () => void;
  peers: PeerPresence[];
  chatMessages: CollabChatMessage[];
  onSendChat: (text: string) => void;
}

export const P2PCollabPanel: React.FC<P2PCollabPanelProps> = ({
  isConnected,
  roomCode,
  statusText,
  userName,
  userColor,
  onChangeUserName,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onBroadcastMyPage,
  peers,
  chatMessages,
  onSendChat,
}) => {
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [chatDraft, setChatDraft] = useState('');
  const [copied, setCopied] = useState(false);

  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomCode)}`;

  return (
    <div className="flex-1 flex flex-col min-h-0 p-3 space-y-3 overflow-y-auto text-xs">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-bold text-app-text flex items-center gap-1.5">
            <Users className="w-4 h-4 text-teal-600" />
            <span>Colaboración P2P en Tiempo Real</span>
          </h3>
          <p className="text-[11px] text-app-muted">
            WebRTC directo + Multi-ventana local sin servidor central.
          </p>
        </div>
      </div>

      <div className="p-2.5 rounded-xl bg-app-card border border-app-border space-y-1.5">
        <span className="text-[10px] text-app-muted uppercase font-semibold">Tu Identidad de Revisor</span>
        <div className="flex items-center gap-2">
          <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: userColor }} />
          <input
            type="text"
            value={userName}
            onChange={(e) => onChangeUserName(e.target.value)}
            placeholder="Tu nombre..."
            className="flex-1 bg-app-panel border border-app-border rounded-lg px-2 py-1 text-app-text"
          />
        </div>
      </div>

      {!isConnected ? (
        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/25 space-y-2.5">
            <div className="font-bold text-app-text">Crear Nueva Sala de Revisión P2P</div>
            <p className="text-[11px] text-app-sec leading-relaxed">
              Comparte el PDF actual en vivo con cursores láser, notas, sellos y edición sincronizada punto a punto.
            </p>
            <button
              type="button"
              onClick={onCreateRoom}
              className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold flex items-center justify-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" /> Iniciar Sala P2P con este PDF
            </button>
          </div>

          <div className="p-3.5 rounded-xl bg-app-card border border-app-border space-y-2">
            <div className="font-bold text-app-text">Unirse a Sala Existente</div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="Código (ej. WICER-8K2P4M)"
                className="flex-1 bg-app-panel border border-app-border rounded-lg px-2.5 py-1.5 text-app-text font-mono uppercase"
              />
              <button
                type="button"
                onClick={() => {
                  if (joinCodeInput.trim()) onJoinRoom(joinCodeInput.trim());
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
              >
                Unirse
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="p-3 rounded-xl bg-emerald-500/12 border border-emerald-500/30 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-emerald-700 font-bold">
                <Radio className="w-3.5 h-3.5 animate-pulse" /> {roomCode}
              </span>
              <button
                type="button"
                onClick={onLeaveRoom}
                className="flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline"
              >
                <LogOut className="w-3 h-3" /> Salir
              </button>
            </div>
            <div className="text-[11px] text-app-sec">{statusText}</div>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(inviteUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="flex-1 py-1.5 px-2 rounded-lg bg-app-panel hover:bg-app-hover border border-app-border text-app-text flex items-center justify-center gap-1 font-medium"
              >
                <Copy className="w-3 h-3 text-indigo-600" />
                <span>{copied ? '¡Enlace Copiado!' : 'Copiar Link Invitación'}</span>
              </button>

              <button
                type="button"
                onClick={onBroadcastMyPage}
                className="py-1.5 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white flex items-center gap-1 font-medium"
                title="Traer a todos los participantes a mi página actual"
              >
                <Navigation className="w-3 h-3" /> Guiar
              </button>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-app-card border border-app-border space-y-1.5">
            <div className="text-[10px] uppercase font-bold text-app-muted">
              Participantes Activos ({peers.length + 1})
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="flex items-center gap-2 text-app-text font-semibold">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: userColor }} />
                {userName} (Tú)
              </span>
              <span className="text-[10px] text-emerald-600 font-bold font-mono">Online</span>
            </div>
            {peers.map((p) => (
              <div key={p.peerId} className="flex items-center justify-between py-1 border-t border-app-border">
                <span className="flex items-center gap-2 text-app-text">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                  {p.userName}
                </span>
                <span className="text-[10px] font-mono text-indigo-600 font-semibold">Pág. {p.pageIndex + 1}</span>
              </div>
            ))}
          </div>

          <div className="flex-1 flex flex-col min-h-[180px] rounded-xl bg-app-card border border-app-border overflow-hidden">
            <div className="px-3 py-1.5 bg-app-topbar border-b border-app-border text-[11px] font-bold text-app-text">
              Chat de Revisión P2P
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {chatMessages.length === 0 ? (
                <p className="text-[11px] text-app-muted">
                  Abre el enlace copiado en otra ventana o compártelo con un colega para ver cursores y mensajes en vivo.
                </p>
              ) : (
                chatMessages.map((m) => (
                  <div key={m.id} className="text-[11px] space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold" style={{ color: m.color }}>
                        {m.userName}
                      </span>
                      <span className="text-[9px] text-app-muted font-mono">{m.timestamp}</span>
                    </div>
                    <div className="text-app-text bg-app-panel border border-app-border rounded-lg px-2.5 py-1.5">
                      {m.text}
                    </div>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatDraft.trim()) return;
                onSendChat(chatDraft.trim());
                setChatDraft('');
              }}
              className="p-2 border-t border-app-border bg-app-topbar flex gap-1.5"
            >
              <input
                type="text"
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                placeholder="Mensaje al equipo..."
                className="flex-1 bg-app-panel border border-app-border rounded-lg px-2.5 py-1 text-app-text focus:outline-none focus:border-indigo-500"
              />
              <button type="submit" className="p-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white">
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </>
      )}
    </div>
  );
};
