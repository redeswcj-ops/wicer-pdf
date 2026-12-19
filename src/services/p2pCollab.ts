import Peer, { DataConnection } from 'peerjs';
import {
  BatesConfig,
  HeaderFooterConfig,
  NativeTextBlock,
  PdfOverlayObject,
  WatermarkConfig,
} from '../types/pdf';

export interface PeerPresence {
  peerId: string;
  userName: string;
  color: string;
  pageIndex: number;
  x: number;
  y: number;
  lastSeen: number;
}

export interface CollabChatMessage {
  id: string;
  peerId: string;
  userName: string;
  color: string;
  text: string;
  timestamp: string;
}

export interface FullDocSyncPayload {
  docName: string;
  pdfBase64: string;
  objects: PdfOverlayObject[];
  nativeTextBlocks: NativeTextBlock[];
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  bates: BatesConfig;
}

export type P2PWireMessage =
  | {
      type: 'hello' | 'request-full-sync';
      senderId: string;
      userName: string;
      color: string;
    }
  | {
      type: 'full-sync';
      senderId: string;
      payload: FullDocSyncPayload;
    }
  | {
      type: 'cursor';
      senderId: string;
      userName: string;
      color: string;
      pageIndex: number;
      x: number;
      y: number;
    }
  | {
      type: 'objects-update';
      senderId: string;
      objects: PdfOverlayObject[];
    }
  | {
      type: 'native-text-update';
      senderId: string;
      blockId: string;
      patch: Partial<NativeTextBlock>;
    }
  | {
      type: 'presenter-jump';
      senderId: string;
      userName: string;
      pageIndex: number;
    }
  | {
      type: 'chat';
      senderId: string;
      msg: CollabChatMessage;
    };

const PEER_COLORS = ['#ec4899', '#10b981', '#f59e0b', '#06b6d4', '#8b5cf6', '#ef4444'];

export function pickRandomPeerColor(): string {
  return PEER_COLORS[Math.floor(Math.random() * PEER_COLORS.length)];
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'WICER-';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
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

export class P2PCollabSession {
  public readonly localPeerId: string;
  public readonly roomCode: string;
  public readonly isHost: boolean;
  public userName: string;
  public color: string;

  private bc: BroadcastChannel | null = null;
  private peer: Peer | null = null;
  private connections: Map<string, DataConnection> = new Map();
  private onMessageCb: (msg: P2PWireMessage) => void;
  private onStatusCb: (status: string) => void;

  constructor(opts: {
    roomCode: string;
    isHost: boolean;
    userName: string;
    color: string;
    onMessage: (msg: P2PWireMessage) => void;
    onStatus: (status: string) => void;
  }) {
    this.roomCode = opts.roomCode.trim().toUpperCase();
    this.isHost = opts.isHost;
    this.userName = opts.userName;
    this.color = opts.color;
    this.onMessageCb = opts.onMessage;
    this.onStatusCb = opts.onStatus;
    this.localPeerId = `p-${Math.random().toString(36).slice(2, 9)}`;

    this.initBroadcastChannel();
    this.initWebRtcPeer();
  }

  private initBroadcastChannel() {
    if (typeof BroadcastChannel === 'undefined') return;
    this.bc = new BroadcastChannel(`wicerpdf-p2p-${this.roomCode}`);
    this.bc.onmessage = (ev) => {
      const data = ev.data as P2PWireMessage;
      if (!data || data.senderId === this.localPeerId) return;
      this.onMessageCb(data);
    };
  }

  private initWebRtcPeer() {
    try {
      const hostBrokerId = `wicerpdf-host-${this.roomCode.toLowerCase().replace(/[^a-z0-9-]/g, '')}`;
      this.peer = this.isHost ? new Peer(hostBrokerId) : new Peer();

      this.peer.on('open', () => {
        if (this.isHost) {
          this.onStatusCb(`Sala P2P Activa (${this.roomCode}) · WebRTC + Local`);
          this.broadcast({
            type: 'hello',
            senderId: this.localPeerId,
            userName: this.userName,
            color: this.color,
          });
        } else {
          this.onStatusCb(`Conectando a ${this.roomCode}...`);
          // Request sync via local BroadcastChannel right away if host is on same machine
          this.broadcast({
            type: 'request-full-sync',
            senderId: this.localPeerId,
            userName: this.userName,
            color: this.color,
          });

          const conn = this.peer!.connect(hostBrokerId, { reliable: true });
          this.registerDataConnection(conn, true);
        }
      });

      this.peer.on('connection', (conn) => {
        this.registerDataConnection(conn, false);
      });

      this.peer.on('error', () => {
        // Even if offline or signaling broker unreachable, BroadcastChannel works 100% locally!
        this.onStatusCb(`Sala Local Multi-Ventana Activa (${this.roomCode})`);
      });
    } catch {
      this.onStatusCb(`Sala Local Activa (${this.roomCode})`);
    }
  }

  private registerDataConnection(conn: DataConnection, requestSyncOnOpen: boolean) {
    conn.on('open', () => {
      this.connections.set(conn.peer, conn);
      this.onStatusCb(`Conectado P2P WebRTC (${this.connections.size + 1} participantes)`);
      if (requestSyncOnOpen) {
        conn.send({
          type: 'request-full-sync',
          senderId: this.localPeerId,
          userName: this.userName,
          color: this.color,
        } satisfies P2PWireMessage);
      }
    });

    conn.on('data', (raw) => {
      const msg = raw as P2PWireMessage;
      if (!msg || msg.senderId === this.localPeerId) return;
      this.onMessageCb(msg);
      // If host receives message from one WebRTC peer, relay to other connected WebRTC peers in star mesh
      if (this.isHost && msg.type !== 'request-full-sync') {
        for (const [pid, otherConn] of this.connections.entries()) {
          if (pid !== conn.peer && otherConn.open) {
            otherConn.send(msg);
          }
        }
      }
    });

    conn.on('close', () => {
      this.connections.delete(conn.peer);
    });
  }

  public broadcast(msg: P2PWireMessage) {
    // 1. Local multi-tab BroadcastChannel
    try {
      this.bc?.postMessage(msg);
    } catch {
      // Ignore closed channel
    }

    // 2. Remote WebRTC DataChannels
    for (const conn of this.connections.values()) {
      if (conn.open) {
        try {
          conn.send(msg);
        } catch {
          // Ignore dropped peer frame
        }
      }
    }
  }

  public destroy() {
    try {
      this.bc?.close();
    } catch {
      // Ignore
    }
    for (const conn of this.connections.values()) {
      try {
        conn.close();
      } catch {
        // Ignore
      }
    }
    this.connections.clear();
    try {
      this.peer?.destroy();
    } catch {
      // Ignore
    }
  }
}
