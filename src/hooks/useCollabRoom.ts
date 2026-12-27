import {
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { askConfirm, askText } from '../components/dialogs';
import {
  type CollabChatMessage,
  type CollabSession,
  GuestSession,
  HostSession,
  type PeerPresence,
  type SessionEnd,
  type SessionEvents,
  pickRandomPeerColor,
  uint8ToB64,
} from '../services/p2pCollab';
import {
  type FullDocSyncPayload,
  type PeerIdentity,
  type RoomEvent,
  generateRoomCode,
  normalizeRoomCode,
} from '../services/roomProtocol';
import { applyItems, diffItems, isEmptyChange } from '../services/roomSync';
import type { DocumentTab } from '../types/pdf';

const CURSOR_INTERVAL_MS = 48;

const END_MESSAGES: Record<SessionEnd, string> = {
  rejected: 'El anfitrión no ha aceptado tu solicitud.',
  full: 'La sala está llena. Inténtalo más tarde.',
  removed: 'El anfitrión te ha quitado de la sala.',
  closed: 'El anfitrión ha cerrado la sala.',
  lost: 'Se ha perdido la conexión con la sala.',
  'not-found': 'No se ha encontrado la sala. Comprueba el código y que el anfitrión la tenga abierta.',
  offline: 'No se ha podido conectar con la sala. Comprueba tu conexión a internet.',
};

type Stage = 'idle' | 'waiting' | 'in';

/** Lo último que comparten todos los equipos: lo que difiera de esto está por enviar. */
type Shared = Pick<DocumentTab, 'pdfBytes' | 'objects' | 'nativeTextBlocks' | 'textPendingFrom'>;

const sharedOf = ({ pdfBytes, objects, nativeTextBlocks, textPendingFrom }: DocumentTab): Shared => ({
  pdfBytes,
  objects,
  nativeTextBlocks,
  textPendingFrom,
});

const fullSyncOf = (tab: DocumentTab): RoomEvent => ({
  type: 'full-sync',
  payload: {
    docName: tab.name,
    pdfBase64: uint8ToB64(tab.pdfBytes),
    objects: tab.objects,
    nativeTextBlocks: tab.nativeTextBlocks,
    watermark: tab.watermark,
    headerFooter: tab.headerFooter,
    bates: tab.bates,
    ...(tab.isProtected ? { isProtected: true } : {}),
  },
});

interface RoomDeps {
  tabs: DocumentTab[];
  setTabs: Dispatch<SetStateAction<DocumentTab[]>>;
  activeTabId: string;
  setActiveTabId: (id: string) => void;
  activeTabRef: MutableRefObject<DocumentTab | null>;
  /** La app ya ha recuperado los documentos guardados y puede mostrar preguntas. */
  isReady: boolean;
  withFullText: (tab: DocumentTab) => Promise<DocumentTab | null>;
  openSharedDocument: (doc: FullDocSyncPayload) => Promise<DocumentTab>;
  jumpToPage: (pageIndex: number) => void;
  showToast: (text: string) => void;
  onEnter: () => void;
}

/** Sala en equipo: comparte una sola pestaña, y solo con quien el anfitrión deja entrar. */
export function useCollabRoom(deps: RoomDeps) {
  const { tabs, setTabs, activeTabRef, isReady, showToast } = deps;
  const depsRef = useRef(deps);
  depsRef.current = deps;

  const [userName, setUserName] = useState(() => `Revisor-${Math.floor(100 + Math.random() * 899)}`);
  const [userColor, setUserColor] = useState(pickRandomPeerColor);
  const [stage, setStage] = useState<Stage>('idle');
  const [isHost, setIsHost] = useState(false);
  const [roomCode, setRoomCode] = useState('');
  const [status, setStatus] = useState('');
  const [peers, setPeers] = useState<PeerIdentity[]>([]);
  const [cursors, setCursors] = useState<Record<string, { pageIndex: number; x: number; y: number }>>({});
  const [requests, setRequests] = useState<PeerIdentity[]>([]);
  const [chat, setChat] = useState<CollabChatMessage[]>([]);
  const [sharedTabId, setSharedTabId] = useState<string | null>(null);

  const sessionRef = useRef<CollabSession | null>(null);
  const sharedTabIdRef = useRef<string | null>(null);
  const sharedRef = useRef<Shared | null>(null);
  const lastCursorRef = useRef(0);
  const joinedByLinkRef = useRef(false);

  const share = useCallback((tab: DocumentTab | null) => {
    sharedTabIdRef.current = tab?.id ?? null;
    sharedRef.current = tab && sharedOf(tab);
    setSharedTabId(tab?.id ?? null);
  }, []);

  const reset = useCallback(() => {
    sessionRef.current = null;
    share(null);
    setStage('idle');
    setPeers([]);
    setCursors({});
    setRequests([]);
    setStatus('');
  }, [share]);

  const leave = useCallback(() => {
    sessionRef.current?.destroy();
    reset();
  }, [reset]);

  const addChat = (from: { userName: string; color: string }, text: string) =>
    setChat((prev) => [
      ...prev.slice(-499),
      {
        id: crypto.randomUUID(),
        userName: from.userName,
        color: from.color,
        text,
        timestamp: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
      },
    ]);

  const receive = useCallback(
    async (event: RoomEvent, from: PeerIdentity, isCurrent: () => boolean) => {
      switch (event.type) {
        case 'full-sync': {
          const opened = await depsRef.current.openSharedDocument(event.payload);
          if (!isCurrent()) return;
          const previousId = sharedTabIdRef.current;
          const tab = previousId ? { ...opened, id: previousId } : opened;
          flushSync(() => {
            share(tab);
            setTabs((prev) =>
              prev.some((t) => t.id === tab.id)
                ? prev.map((t) =>
                    t.id === tab.id
                      ? { ...tab, zoom: t.zoom, currentPage: Math.min(t.currentPage, tab.pageCount - 1) }
                      : t
                  )
                : [...prev, tab]
            );
          });
          if (!previousId) {
            depsRef.current.setActiveTabId(tab.id);
            depsRef.current.onEnter();
          }
          return;
        }
        case 'changes': {
          const id = sharedTabIdRef.current;
          const shared = sharedRef.current;
          if (!id || !shared) return;
          const apply = <T extends Pick<DocumentTab, 'objects' | 'nativeTextBlocks'>>(t: T): T => ({
            ...t,
            objects: applyItems(t.objects, event.objects),
            nativeTextBlocks: applyItems(t.nativeTextBlocks, event.blocks),
          });
          // En un solo paso: si lo compartido y la pestaña se separasen, se devolvería como cambio propio.
          sharedRef.current = apply(shared);
          flushSync(() => setTabs((prev) => prev.map((t) => (t.id === id ? apply(t) : t))));
          return;
        }
        case 'cursor':
          setCursors((prev) => ({ ...prev, [from.peerId]: { pageIndex: event.pageIndex, x: event.x, y: event.y } }));
          return;
        case 'presenter-jump':
          if (activeTabRef.current?.id !== sharedTabIdRef.current) return;
          depsRef.current.jumpToPage(event.pageIndex);
          showToast(`${from.userName} te ha llevado a la página ${event.pageIndex + 1}.`);
          return;
        case 'chat':
          addChat(from, event.text);
      }
    },
    [activeTabRef, setTabs, share, showToast]
  );

  /** Eventos de una sesión; los mensajes se atienden en orden aunque abrir el PDF tarde. */
  const sessionEvents = useCallback((): { events: SessionEvents; isCurrent: () => boolean; begin: (s: CollabSession) => void } => {
    let session: CollabSession | null = null;
    const isCurrent = () => session !== null && sessionRef.current === session;
    let queue: Promise<void> = Promise.resolve();
    let known: PeerIdentity[] = [];
    return {
      isCurrent,
      begin: (s) => {
        session = s;
        sessionRef.current = s;
      },
      events: {
        status: setStatus,
        roster: (next: PeerIdentity[], myColor?: string) => {
          if (myColor) setUserColor(myColor);
          const has = (all: PeerIdentity[], p: PeerIdentity) => all.some((x) => x.peerId === p.peerId);
          for (const p of next) if (!has(known, p)) showToast(`${p.userName} está en la sala.`);
          for (const p of known) if (!has(next, p)) showToast(`${p.userName} ha salido de la sala.`);
          known = next;
          setPeers(next);
        },
        event: (event, from) => {
          queue = queue.then(async () => {
            if (!isCurrent()) return;
            try {
              await receive(event, from, isCurrent);
            } catch (err) {
              console.error(err);
              showToast('No se pudo aplicar un cambio de la sala.');
            }
          });
        },
        ended: (reason) => {
          if (!isCurrent()) return;
          reset();
          showToast(END_MESSAGES[reason]);
        },
      },
    };
  }, [receive, reset, showToast]);

  const enter = useCallback(
    (code: string, host: boolean) => {
      sessionRef.current?.destroy();
      reset();
      setChat([]);
      setRoomCode(code);
      setIsHost(host);
      setStage(host ? 'in' : 'waiting');
    },
    [reset]
  );

  const me = { userName: userName.trim() || 'Invitado', color: userColor };

  const createRoom = async () => {
    const tab = activeTabRef.current;
    if (!tab) return;
    if (
      tab.objects.some((o) => o.kind === 'redaction') &&
      !(await askConfirm({
        title: '¿Compartir el original?',
        message:
          'Los invitados recibirán el PDF original, con el contenido que has censurado todavía dentro. ' +
          'Para compartirlo censurado, descárgalo y abre esa copia.',
        confirmLabel: 'Compartir original',
      }))
    ) {
      return;
    }
    const code = generateRoomCode();
    enter(code, true);
    share(activeTabRef.current ?? tab);
    const { events, begin, isCurrent } = sessionEvents();
    const session = new HostSession(code, me, {
      ...events,
      requests: setRequests,
      approved: (peerId) => {
        void (async () => {
          const shared = depsRef.current.tabs.find((t) => t.id === sharedTabIdRef.current);
          const full = shared && (await depsRef.current.withFullText(shared));
          if (full && isCurrent()) session.room.sendTo(peerId, fullSyncOf(full));
        })();
      },
    });
    begin(session);
    depsRef.current.onEnter();
  };

  const joinRoom = (input: string, name = me.userName) => {
    const code = normalizeRoomCode(input);
    if (!code) {
      showToast('Ese código no es válido. Tiene esta forma: WICER-XXXXX-XXXXX.');
      return;
    }
    enter(code, false);
    const { events, begin } = sessionEvents();
    begin(new GuestSession(code, { ...me, userName: name }, { ...events, approved: () => setStage('in') }));
  };

  // Entrada por enlace (?room=…): se pide el nombre, que es lo que verá el anfitrión al decidir.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (!isReady || !code || joinedByLinkRef.current) return;
    joinedByLinkRef.current = true;
    window.history.replaceState(null, '', window.location.pathname);
    void askText({
      title: 'Entrar en la sala',
      message: 'El anfitrión verá este nombre y decidirá si te deja entrar.',
      label: 'Tu nombre',
      defaultValue: userName,
      confirmLabel: 'Pedir entrar',
    }).then((answer) => {
      if (answer === null) return;
      const name = answer.trim().slice(0, 40) || 'Invitado';
      setUserName(name);
      joinRoom(code, name);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady]);

  useEffect(() => () => sessionRef.current?.destroy(), []);

  // Envía lo que haya cambiado en la pestaña compartida, venga de donde venga (también al deshacer).
  useLayoutEffect(() => {
    const session = sessionRef.current;
    const shared = sharedRef.current;
    if (!session || !shared) return;
    const tab = tabs.find((t) => t.id === sharedTabIdRef.current);
    if (!tab) {
      leave();
      showToast('Has cerrado el documento compartido y has salido de la sala.');
      return;
    }
    if (
      tab.pdfBytes === shared.pdfBytes &&
      tab.objects === shared.objects &&
      tab.nativeTextBlocks === shared.nativeTextBlocks
    ) {
      return;
    }
    sharedRef.current = sharedOf(tab);
    if (tab.pdfBytes !== shared.pdfBytes) {
      // Han cambiado las páginas: los invitados necesitan el documento entero.
      if (session.isHost) session.broadcast(fullSyncOf(tab));
      return;
    }
    const objects = diffItems(shared.objects, tab.objects);
    // El texto que se va leyendo no es una edición: cada invitado lo recibe con el documento.
    const blocks =
      tab.textPendingFrom === shared.textPendingFrom
        ? diffItems(shared.nativeTextBlocks, tab.nativeTextBlocks)
        : { upsert: [], remove: [] };
    if (!isEmptyChange(objects) || !isEmptyChange(blocks)) session.broadcast({ type: 'changes', objects, blocks });
  }, [tabs, leave, showToast]);

  const onSharedTab = () => sharedTabIdRef.current !== null && activeTabRef.current?.id === sharedTabIdRef.current;
  const host = () => (sessionRef.current instanceof HostSession ? sessionRef.current.room : null);

  const presence: PeerPresence[] = peers.map((p) => ({ ...p, ...(cursors[p.peerId] ?? { pageIndex: 0, x: -1, y: -1 }) }));

  return {
    /** Un invitado no puede cambiar las páginas del documento compartido. */
    locksPages: () => sessionRef.current !== null && !sessionRef.current.isHost && onSharedTab(),
    cursorsOnPage: (tabId: string, pageIndex: number) =>
      tabId === sharedTabId ? presence.filter((p) => cursors[p.peerId]?.pageIndex === pageIndex) : [],
    sendCursor: (pageIndex: number, x: number, y: number) => {
      const now = performance.now();
      if (!onSharedTab() || now - lastCursorRef.current < CURSOR_INTERVAL_MS) return;
      lastCursorRef.current = now;
      sessionRef.current?.broadcast({ type: 'cursor', pageIndex, x, y });
    },
    notices: {
      requests,
      onApprove: (peerId: string) => host()?.approve(peerId),
      onReject: (peerId: string) => host()?.reject(peerId),
      waiting: stage === 'waiting' ? status : null,
      onCancelWaiting: leave,
    },
    panel: {
      stage,
      isHost,
      roomCode,
      statusText: status,
      userName,
      userColor,
      onChangeUserName: setUserName,
      onCreateRoom: () => void createRoom(),
      onJoinRoom: (code: string) => joinRoom(code),
      onLeaveRoom: () => {
        leave();
        showToast(isHost ? 'Sala cerrada.' : 'Has salido de la sala.');
      },
      canGuide: sharedTabId === deps.activeTabId,
      onBroadcastMyPage: () => {
        const tab = activeTabRef.current;
        if (!tab || !onSharedTab()) return;
        sessionRef.current?.broadcast({ type: 'presenter-jump', pageIndex: tab.currentPage });
        showToast(`Todos ven ahora la página ${tab.currentPage + 1}.`);
      },
      peers: presence,
      onRemovePeer: (peerId: string) => host()?.remove(peerId),
      chatMessages: chat,
      onSendChat: (text: string) => {
        addChat(me, text);
        sessionRef.current?.broadcast({ type: 'chat', text });
      },
    },
  };
}

export type CollabPanelProps = ReturnType<typeof useCollabRoom>['panel'];
