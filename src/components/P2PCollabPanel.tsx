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
          <h3 className="font-bold text-white flex items-center gap-1.5">
            <Users className="w-4 h-4 text-cyan-400" />
            <span>Colaboración P2P en Tiempo Real</span>
          </h3>
          <p className="text-[11px] text-slate-400">
            WebRTC directo + Multi-ventana local sin servidor central.
          </p>
        </div>
      </div>

      {/* Reviewer Identity */}
      <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
        <span className="text-[10px] text-slate-400 uppercase font-semibold">Tu Identidad de Revisor</span>
        <div className="flex items-center gap-2">
          <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: userColor }} />
          <input
            type="text"
            value={userName}
            onChange={(e) => onChangeUserName(e.target.value)}
            placeholder="Tu nombre..."
            className="flex-1 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"
          />
        </div>
      </div>

      {!isConnected ? (
        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-gradient-to-br from-indigo-950/70 to-slate-950 border border-indigo-500/30 space-y-2.5">
            <div className="font-bold text-white">Crear Nueva Sala de Revisión P2P</div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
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

          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div className="font-bold text-slate-200">Unirse a Sala Existente</div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="Código (ej. WICER-8K2P4M)"
                className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono uppercase"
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
          {/* Active Room Box */}
          <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/35 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-emerald-300 font-bold">
                <Radio className="w-3.5 h-3.5 animate-pulse" /> {roomCode}
              </span>
              <button
                type="button"
                onClick={onLeaveRoom}
                className="flex items-center gap-1 text-[11px] text-rose-400 hover:text-rose-300"
              >
                <LogOut className="w-3 h-3" /> Salir
              </button>
            </div>
            <div className="text-[11px] text-slate-300">{statusText}</div>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(inviteUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="flex-1 py-1.5 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center gap-1 font-medium"
              >
                <Copy className="w-3 h-3 text-indigo-400" />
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

          {/* Connected Peers List */}
          <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
            <div className="text-[10px] uppercase font-bold text-slate-400">
              Participantes Activos ({peers.length + 1})
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="flex items-center gap-2 text-white font-medium">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: userColor }} />
                {userName} (Tú)
              </span>
              <span className="text-[10px] text-emerald-400 font-mono">Online</span>
            </div>
            {peers.map((p) => (
              <div key={p.peerId} className="flex items-center justify-between py-1 border-t border-slate-800/70">
                <span className="flex items-center gap-2 text-slate-200">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                  {p.userName}
                </span>
                <span className="text-[10px] font-mono text-indigo-300">Pág. {p.pageIndex + 1}</span>
              </div>
            ))}
          </div>

          {/* Real-Time P2P Chat */}
          <div className="flex-1 flex flex-col min-h-[180px] rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
            <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-[11px] font-semibold text-slate-300">
              Chat de Revisión P2P
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {chatMessages.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Abre el enlace copiado en otra ventana o compártelo con un colega para ver cursores y mensajes en vivo.
                </p>
              ) : (
                chatMessages.map((m) => (
                  <div key={m.id} className="text-[11px] space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold" style={{ color: m.color }}>
                        {m.userName}
                      </span>
                      <span className="text-[9px] text-slate-500 font-mono">{m.timestamp}</span>
                    </div>
                    <div className="text-slate-200 bg-slate-900 rounded-lg px-2.5 py-1.5">{m.text}</div>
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
              className="p-2 border-t border-slate-800 flex gap-1.5"
            >
              <input
                type="text"
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                placeholder="Mensaje al equipo..."
                className="flex-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-white focus:outline-none focus:border-indigo-500"
              />
              <button type="submit" className="p-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white">
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </>
      )}
    </div>
  );
};
