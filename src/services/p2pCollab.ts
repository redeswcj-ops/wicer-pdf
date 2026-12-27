import Peer, { type DataConnection } from 'peerjs';
import { type EndReason, GuestRoom, HostRoom, type LinkHandlers, PEER_COLORS, type RoomLink } from './room';
import { type PeerIdentity, type RoomEvent, generatePeerId } from './roomProtocol';

export interface PeerPresence extends PeerIdentity {
  pageIndex: number;
  x: number;
  y: number;
}

export interface CollabChatMessage {
  id: string;
  userName: string;
  color: string;
  text: string;
  timestamp: string;
}

export type SessionEnd = EndReason | 'not-found' | 'offline';

export function pickRandomPeerColor(): string {
  return PEER_COLORS[Math.floor(Math.random() * PEER_COLORS.length)];
}

export function uint8ToB64(bytes: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(bin);
}

export function b64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const HOST = 'host';
const LOCAL_WAIT_MS = 600;
const NETWORK_WAIT_MS = 20_000;
const RECONNECT_MS = 4000;

/** Mensaje entre ventanas del mismo navegador. `hail` pregunta si el anfitrión está aquí. */
interface LocalEnvelope {
  from: string;
  to: string;
  kind: 'hail' | 'here' | 'data';
  data?: string;
}

const brokerId = (roomCode: string) => `wicerpdf-host-${roomCode.toLowerCase()}`;

/** Un mensaje enviado justo antes de cerrar se perdería: se le da tiempo a salir. */
const networkLink = (conn: DataConnection): RoomLink => ({
  send: (data) => void conn.send(data),
  close: () => void setTimeout(() => conn.close(), 500),
});

const bindConnection = (conn: DataConnection, handlers: LinkHandlers) => {
  conn.on('data', handlers.receive);
  conn.on('close', handlers.closed);
  conn.on('error', handlers.closed);
};

const openLocalChannel = (roomCode: string) =>
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`wicerpdf-sala-${roomCode}`);

export interface CollabSession {
  readonly isHost: boolean;
  broadcast: (event: RoomEvent) => void;
  destroy: () => void;
}

export interface SessionEvents {
  status: (text: string) => void;
  roster: (peers: PeerIdentity[]) => void;
  event: (event: RoomEvent, from: PeerIdentity) => void;
  ended: (reason: SessionEnd) => void;
}

interface Me {
  userName: string;
  color: string;
}

export class HostSession implements CollabSession {
  readonly isHost = true;
  readonly room: HostRoom;
  private readonly channel: BroadcastChannel | null;
  private readonly local = new Map<string, LinkHandlers>();
  private peer: Peer | null = null;
  private destroyed = false;

  constructor(
    private readonly roomCode: string,
    me: Me,
    private readonly on: SessionEvents & { requests: (waiting: PeerIdentity[]) => void; approved: (peerId: string) => void }
  ) {
    this.room = new HostRoom({ peerId: generatePeerId(), ...me }, on);

    this.channel = openLocalChannel(roomCode);
    this.channel?.addEventListener('message', (ev) => this.onLocal(ev.data as LocalEnvelope));

    on.status('Abriendo la sala…');
    this.openPeer();
    window.addEventListener('pagehide', this.destroy);
  }

  private openPeer() {
    const peer = new Peer(brokerId(this.roomCode));
    this.peer = peer;
    peer.on('open', () => this.on.status('Sala abierta. Tú decides quién entra.'));
    peer.on('connection', (conn) => conn.on('open', () => bindConnection(conn, this.room.connect(networkLink(conn)))));
    // Sin el servidor de encuentro no pueden llegar invitados nuevos, pero los que ya están siguen.
    peer.on('error', () => {
      if (peer.disconnected) this.on.status('Sin conexión para invitar a otros equipos. Reintentando…');
    });
    peer.on('disconnected', () => {
      setTimeout(() => {
        if (this.destroyed) return;
        if (peer.destroyed) this.openPeer();
        else peer.reconnect();
      }, RECONNECT_MS);
    });
  }

  broadcast = (event: RoomEvent) => this.room.broadcast(event);

  destroy = () => {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener('pagehide', this.destroy);
    this.room.close();
    this.channel?.close();
    setTimeout(() => this.peer?.destroy(), 600);
  };

  private onLocal({ from, to, kind, data }: LocalEnvelope) {
    if (to !== HOST) return;
    const reply = (envelope: Omit<LocalEnvelope, 'from' | 'to'>) =>
      this.channel?.postMessage({ from: HOST, to: from, ...envelope } satisfies LocalEnvelope);
    if (kind === 'hail') {
      reply({ kind: 'here' });
      return;
    }
    let handlers = this.local.get(from);
    if (!handlers) {
      handlers = this.room.connect({
        send: (out) => reply({ kind: 'data', data: out }),
        close: () => void this.local.delete(from),
      });
      this.local.set(from, handlers);
    }
    handlers.receive(data);
  }
}

export class GuestSession implements CollabSession {
  readonly isHost = false;
  private readonly room: GuestRoom;
  private readonly localId = generatePeerId();
  private readonly channel: BroadcastChannel | null;
  private localHandlers: LinkHandlers | null = null;
  private peer: Peer | null = null;
  private timer: ReturnType<typeof setTimeout>;
  private finished = false;

  constructor(
    private readonly roomCode: string,
    me: Me,
    private readonly on: SessionEvents & { approved: () => void }
  ) {
    this.room = new GuestRoom(me, {
      pending: () => on.status('Esperando a que el anfitrión te deje entrar…'),
      approved: () => {
        on.status('Estás dentro de la sala.');
        on.approved();
      },
      roster: on.roster,
      event: on.event,
      ended: (reason) => this.finish(reason),
    });
    on.status('Buscando la sala…');

    this.channel = openLocalChannel(roomCode);
    this.channel?.addEventListener('message', (ev) => this.onLocal(ev.data as LocalEnvelope));
    this.post('hail');
    this.timer = setTimeout(() => this.useNetwork(), LOCAL_WAIT_MS);
    window.addEventListener('pagehide', this.destroy);
  }

  broadcast = (event: RoomEvent) => this.room.broadcast(event);

  destroy = () => {
    if (this.finished) return;
    this.room.leave();
    this.release();
  };

  private finish(reason: SessionEnd) {
    if (this.finished) return;
    this.release();
    this.on.ended(reason);
  }

  private release() {
    this.finished = true;
    clearTimeout(this.timer);
    window.removeEventListener('pagehide', this.destroy);
    this.channel?.close();
    const { peer } = this;
    if (peer) setTimeout(() => peer.destroy(), 600);
  }

  private post(kind: LocalEnvelope['kind'], data?: string) {
    if (!this.finished) this.channel?.postMessage({ from: this.localId, to: HOST, kind, data } satisfies LocalEnvelope);
  }

  private onLocal({ from, to, kind, data }: LocalEnvelope) {
    if (from !== HOST || to !== this.localId || this.peer) return;
    if (kind === 'here' && !this.localHandlers) {
      clearTimeout(this.timer);
      this.localHandlers = this.room.connect({ send: (out) => this.post('data', out), close: () => {} });
    } else if (kind === 'data') {
      this.localHandlers?.receive(data);
    }
  }

  private useNetwork() {
    const peer = new Peer();
    this.peer = peer;
    let connected = false;
    this.timer = setTimeout(() => this.finish('not-found'), NETWORK_WAIT_MS);
    peer.on('open', () => {
      if (connected || this.finished) return;
      const conn = peer.connect(brokerId(this.roomCode), { reliable: true });
      conn.on('open', () => {
        connected = true;
        clearTimeout(this.timer);
        bindConnection(conn, this.room.connect(networkLink(conn)));
      });
    });
    peer.on('error', (err) => {
      if (!connected) this.finish(err.type === 'peer-unavailable' ? 'not-found' : 'offline');
    });
  }
}
