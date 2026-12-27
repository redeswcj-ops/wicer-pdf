import {
  type HostPacket,
  type PeerIdentity,
  type RefusalReason,
  type RoomEvent,
  generatePeerId,
  parseGuestPacket,
  parseHostPacket,
} from './roomProtocol';

/** Conexión ya abierta con otro participante, sea por la red o entre ventanas del navegador. */
export interface RoomLink {
  send: (data: string) => void;
  close: () => void;
}

/** Lo que la conexión avisa a la sala. */
export interface LinkHandlers {
  receive: (raw: unknown) => void;
  closed: () => void;
}

const MAX_PENDING = 5;
const MAX_GUESTS = 10;
const JOIN_TIMEOUT_MS = 10_000;

/** Uno por participante con la sala llena; todos admiten texto blanco encima. */
export const PEER_COLORS = [
  '#be185d', '#047857', '#b45309', '#0e7490', '#7c3aed', '#dc2626',
  '#1d4ed8', '#4d7c0f', '#a21caf', '#475569', '#78350f',
];

interface Guest {
  link: RoomLink;
  who: PeerIdentity;
}

/**
 * Sala vista por el anfitrión. Nadie recibe ni envía nada hasta que el anfitrión lo aprueba, y
 * la identidad de cada mensaje la pone el anfitrión: un invitado no puede hablar por otro.
 */
export class HostRoom {
  private readonly pending = new Map<string, Guest>();
  private readonly guests = new Map<string, Guest>();
  private unidentified = 0;

  constructor(
    readonly me: PeerIdentity,
    private readonly on: {
      requests: (waiting: PeerIdentity[]) => void;
      roster: (peers: PeerIdentity[]) => void;
      approved: (peerId: string) => void;
      event: (event: RoomEvent, from: PeerIdentity) => void;
    }
  ) {}

  connect(link: RoomLink): LinkHandlers {
    const peerId = generatePeerId();
    let state: 'new' | 'joined' | 'closed' = 'new';

    const identified = () => {
      clearTimeout(timer);
      this.unidentified--;
    };
    const drop = (reason?: RefusalReason) => {
      if (state === 'closed') return;
      if (state === 'new') identified();
      state = 'closed';
      if (reason) this.send(link, { type: 'refused', reason });
      link.close();
      if (this.pending.delete(peerId)) this.notifyRequests();
      if (this.guests.delete(peerId)) this.notifyRoster();
    };

    this.unidentified++;
    const timer = setTimeout(() => drop(), JOIN_TIMEOUT_MS);
    if (this.unidentified > MAX_PENDING) drop('full');

    return {
      closed: () => drop(),
      receive: (raw) => {
        if (state === 'closed') return;
        const guest = this.guests.get(peerId);
        const packet = parseGuestPacket(raw, Boolean(guest));
        if (!packet) return;

        if (packet.type === 'leave') {
          drop();
        } else if (packet.type === 'join' && state === 'new') {
          if (this.pending.size >= MAX_PENDING || this.guests.size >= MAX_GUESTS) return drop('full');
          identified();
          state = 'joined';
          this.pending.set(peerId, { link, who: { peerId, userName: packet.userName, color: packet.color } });
          this.send(link, { type: 'pending' });
          this.notifyRequests();
        } else if (packet.type === 'event' && guest) {
          this.relay(packet.event, guest.who, peerId);
          this.on.event(packet.event, guest.who);
        }
      },
    };
  }

  approve(peerId: string) {
    const guest = this.pending.get(peerId);
    if (!guest) return;
    if (this.guests.size >= MAX_GUESTS) {
      this.dismiss(this.pending, peerId, 'full');
      this.notifyRequests();
      return;
    }
    this.pending.delete(peerId);
    const used = [this.me, ...[...this.guests.values()].map((g) => g.who)].map((who) => who.color);
    if (used.includes(guest.who.color)) {
      guest.who = { ...guest.who, color: PEER_COLORS.find((c) => !used.includes(c)) ?? guest.who.color };
    }
    this.guests.set(peerId, guest);
    this.send(guest.link, { type: 'approved', peerId });
    this.notifyRequests();
    this.notifyRoster();
    this.on.approved(peerId);
  }

  reject(peerId: string) {
    this.dismiss(this.pending, peerId, 'rejected');
    this.notifyRequests();
  }

  remove(peerId: string) {
    this.dismiss(this.guests, peerId, 'removed');
    this.notifyRoster();
  }

  broadcast(event: RoomEvent) {
    this.relay(event, this.me);
  }

  sendTo(peerId: string, event: RoomEvent) {
    const guest = this.guests.get(peerId);
    if (guest) this.send(guest.link, { type: 'event', from: this.me, event });
  }

  close() {
    for (const group of [this.pending, this.guests]) for (const peerId of [...group.keys()]) this.dismiss(group, peerId, 'closed');
  }

  private dismiss(group: Map<string, Guest>, peerId: string, reason: RefusalReason) {
    const guest = group.get(peerId);
    if (!guest) return;
    group.delete(peerId);
    this.send(guest.link, { type: 'refused', reason });
    guest.link.close();
  }

  private relay(event: RoomEvent, from: PeerIdentity, exceptId?: string) {
    if (this.guests.size === 0) return;
    const data = JSON.stringify({ type: 'event', from, event } satisfies HostPacket);
    for (const [peerId, guest] of this.guests) if (peerId !== exceptId) this.sendRaw(guest.link, data);
  }

  private send(link: RoomLink, packet: HostPacket) {
    this.sendRaw(link, JSON.stringify(packet));
  }

  private sendRaw(link: RoomLink, data: string) {
    try {
      link.send(data);
    } catch {
      // Conexión caída: el propio enlace avisará de su cierre.
    }
  }

  private notifyRequests() {
    this.on.requests([...this.pending.values()].map((g) => g.who));
  }

  private notifyRoster() {
    const peers = [this.me, ...[...this.guests.values()].map((g) => g.who)];
    for (const guest of this.guests.values()) this.send(guest.link, { type: 'roster', peers });
    this.on.roster(peers.slice(1));
  }
}

export type EndReason = RefusalReason | 'lost';

/** Sala vista por un invitado: solo atiende al anfitrión y solo tras ser aprobado. */
export class GuestRoom {
  private peerId: string | null = null;
  private ended = false;
  private link: RoomLink | null = null;

  constructor(
    private readonly me: { userName: string; color: string },
    private readonly on: {
      pending: () => void;
      approved: () => void;
      /** `myColor`: el anfitrión lo cambia si otro participante ya usa el elegido. */
      roster: (others: PeerIdentity[], myColor?: string) => void;
      event: (event: RoomEvent, from: PeerIdentity) => void;
      ended: (reason: EndReason) => void;
    }
  ) {}

  connect(link: RoomLink): LinkHandlers {
    this.link = link;
    link.send(JSON.stringify({ type: 'join', userName: this.me.userName, color: this.me.color }));
    return {
      closed: () => this.end('lost'),
      receive: (raw) => {
        const packet = this.ended ? null : parseHostPacket(raw);
        if (!packet) return;
        if (packet.type === 'refused') return this.end(packet.reason);
        if (packet.type === 'pending') return this.on.pending();
        if (packet.type === 'approved') {
          this.peerId = packet.peerId;
          return this.on.approved();
        }
        if (!this.peerId) return;
        if (packet.type === 'roster') {
          const mine = packet.peers.find((p) => p.peerId === this.peerId);
          this.on.roster(packet.peers.filter((p) => p !== mine), mine?.color);
        }
        else this.on.event(packet.event, packet.from);
      },
    };
  }

  broadcast(event: RoomEvent) {
    if (this.peerId && !this.ended) this.link?.send(JSON.stringify({ type: 'event', event }));
  }

  leave() {
    if (this.ended) return;
    this.ended = true;
    this.link?.send(JSON.stringify({ type: 'leave' }));
    this.link?.close();
  }

  private end(reason: EndReason) {
    if (this.ended) return;
    this.ended = true;
    this.link?.close();
    this.on.ended(reason);
  }
}
