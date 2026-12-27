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
import type { CollabPanelProps } from '../hooks/useCollabRoom';

export const P2PCollabPanel: React.FC<CollabPanelProps> = ({
  stage,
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
  isHost,
  canGuide,
  onRemovePeer,
}) => {
  const isConnected = stage === 'in';
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [chatDraft, setChatDraft] = useState('');
  const [copied, setCopied] = useState(false);

  const inviteUrl = `${window.location.origin}/?room=${encodeURIComponent(roomCode)}`;

  return (
    <div className="flex-1 flex flex-col min-h-0 p-3 space-y-3 overflow-y-auto text-xs">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-app-text flex items-center gap-1.5">
            <Users className="w-4 h-4 text-app-accent" />
            <span>Colaborar en directo</span>
          </h3>
          <p className="text-xs text-app-muted">
            Conexión directa entre los participantes.
          </p>
        </div>
      </div>

      <div className="p-2.5 rounded-xl bg-app-card border border-app-border space-y-1.5">
        <span className="text-xs text-app-muted font-semibold">Tu nombre</span>
        <div className="flex items-center gap-2">
          <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: userColor }} />
          <input
            type="text"
            value={userName}
            onChange={(e) => onChangeUserName(e.target.value)}
            aria-label="Tu nombre"
            maxLength={40}
            disabled={stage !== 'idle'}
            placeholder="Tu nombre"
            className="disabled:opacity-60 min-w-0 flex-1 bg-app-panel border border-app-border rounded-lg px-2 py-1 text-app-text"
          />
        </div>
      </div>

      {!isConnected ? (
        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-app-accentsoft border border-app-accent/25 space-y-2.5">
            <div className="font-semibold text-app-text">Crear una sala</div>
            <p className="text-xs text-app-sec leading-relaxed">
              Comparte este PDF y editadlo a la vez. Tú decides quién entra: nadie recibe el documento sin tu permiso.
            </p>
            <button
              type="button"
              onClick={onCreateRoom}
              className="w-full py-2 rounded-lg bg-app-accent hover:bg-app-accenthover text-white font-semibold flex items-center justify-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" /> Compartir este PDF
            </button>
          </div>

          <div className="p-3.5 rounded-xl bg-app-card border border-app-border space-y-2">
            <div className="font-semibold text-app-text">Unirse a una sala</div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="WICER-XXXXX-XXXXX"
                aria-label="Código de la sala"
                spellCheck={false}
                autoComplete="off"
                className="min-w-0 flex-1 bg-app-panel border border-app-border rounded-lg px-2.5 py-1.5 text-app-text font-mono uppercase"
              />
              <button
                type="button"
                disabled={stage !== 'idle'}
                onClick={() => {
                  if (joinCodeInput.trim()) onJoinRoom(joinCodeInput.trim());
                }}
                className="px-3 py-1.5 rounded-lg bg-app-accent hover:bg-app-accenthover disabled:opacity-50 text-white font-semibold"
              >
                Unirse
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="p-3 rounded-xl bg-app-accentsoft border border-app-accent/30 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-app-accent font-semibold">
                <Radio className="w-3.5 h-3.5 shrink-0" /> <span className="font-mono select-all">{roomCode}</span>
              </span>
              <button
                type="button"
                onClick={onLeaveRoom}
                className="flex items-center gap-1 text-xs font-semibold text-app-danger hover:underline"
              >
                <LogOut className="w-3 h-3" /> {isHost ? 'Cerrar sala' : 'Salir'}
              </button>
            </div>
            <div className="text-xs text-app-sec">{statusText}</div>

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
                <Copy className="w-3 h-3 text-app-accent" />
                <span>{copied ? 'Enlace copiado' : 'Copiar enlace'}</span>
              </button>

              <button
                type="button"
                onClick={onBroadcastMyPage}
                disabled={!canGuide}
                className="disabled:opacity-50 py-1.5 px-2.5 rounded-lg bg-app-accent hover:bg-app-accenthover text-white flex items-center gap-1 font-medium"
                title="Llevar a todos a la página que estás viendo"
              >
                <Navigation className="w-3 h-3" /> Guiar
              </button>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-app-card border border-app-border space-y-1.5">
            <div className="text-xs font-semibold text-app-muted">
              Participantes ({peers.length + 1})
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="flex items-center gap-2 text-app-text font-semibold">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: userColor }} />
                {userName} (Tú)
              </span>
              <span className="text-xs text-app-accent font-semibold font-mono">Conectado</span>
            </div>
            {peers.map((p) => (
              <div key={p.peerId} className="flex items-center justify-between py-1 border-t border-app-border">
                <span className="flex items-center gap-2 text-app-text min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                  <span className="truncate">{p.userName}</span>
                </span>
                {isHost ? (
                  <button
                    type="button"
                    onClick={() => onRemovePeer(p.peerId)}
                    aria-label={`Quitar a ${p.userName} de la sala`}
                    className="shrink-0 px-2 text-xs font-semibold text-app-danger hover:underline"
                  >
                    Quitar
                  </button>
                ) : (
                  <span className="shrink-0 text-xs text-app-sec">Pág. {p.pageIndex + 1}</span>
                )}
              </div>
            ))}
          </div>

          <div className="flex-1 flex flex-col min-h-[180px] rounded-xl bg-app-card border border-app-border overflow-hidden">
            <div className="px-3 py-1.5 bg-app-topbar border-b border-app-border text-xs font-semibold text-app-text">
              Chat
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {chatMessages.length === 0 ? (
                <p className="text-xs text-app-muted">
                  Envía el enlace a quien quieras invitar. Aquí veréis los mensajes de todos.
                </p>
              ) : (
                chatMessages.map((m) => (
                  <div key={m.id} className="text-xs space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 min-w-0 font-semibold text-app-text">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: m.color }} />
                        <span className="truncate">{m.userName}</span>
                      </span>
                      <span className="text-xs text-app-muted font-mono">{m.timestamp}</span>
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
                placeholder="Escribe un mensaje"
                aria-label="Mensaje"
                maxLength={4000}
                className="flex-1 bg-app-panel border border-app-border rounded-lg px-2.5 py-1 text-app-text focus:outline-none focus:border-app-accent"
              />
              <button type="submit" aria-label="Enviar" className="p-1.5 rounded-lg bg-app-accent hover:bg-app-accenthover text-white flex items-center justify-center">
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </>
      )}
    </div>
  );
};
