import type {
  BatesConfig,
  CommentReply,
  HeaderFooterConfig,
  NativeTextBlock,
  NormalizedPoint,
  PdfOverlayObject,
  WatermarkConfig,
} from '../types/pdf';
import type { ItemChanges } from './roomSync';

export interface PeerIdentity {
  peerId: string;
  userName: string;
  color: string;
}

export interface FullDocSyncPayload {
  docName: string;
  pdfBase64: string;
  objects: PdfOverlayObject[];
  nativeTextBlocks: NativeTextBlock[];
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  bates: BatesConfig;
  isProtected?: boolean;
}

/** Lo que viaja por la sala una vez dentro. No lleva remitente: lo pone el anfitrión. */
export type RoomEvent =
  | { type: 'full-sync'; payload: FullDocSyncPayload }
  | { type: 'cursor'; pageIndex: number; x: number; y: number }
  | { type: 'changes'; objects: ItemChanges<PdfOverlayObject>; blocks: ItemChanges<NativeTextBlock> }
  | { type: 'presenter-jump'; pageIndex: number }
  | { type: 'chat'; text: string };

export type RefusalReason = 'rejected' | 'full' | 'removed' | 'closed';

export type HostPacket =
  | { type: 'pending' }
  | { type: 'approved'; peerId: string }
  | { type: 'refused'; reason: RefusalReason }
  | { type: 'roster'; peers: PeerIdentity[] }
  | { type: 'event'; from: PeerIdentity; event: RoomEvent };

export type GuestPacket =
  | { type: 'join'; userName: string; color: string }
  | { type: 'leave' }
  | { type: 'event'; event: RoomEvent };

// ---------------------------------------------------------------------------
// Validación: todo lo que llega de otro equipo se comprueba campo a campo. Lo que
// no está previsto se descarta y un valor raro invalida el mensaje entero.
// ---------------------------------------------------------------------------

type Check<T> = (value: unknown) => T;

const fail = (): never => {
  throw new Error('Mensaje no válido');
};

const text =
  (max: number): Check<string> =>
  (v) =>
    typeof v === 'string' && v.length <= max ? v : fail();

const matching =
  (pattern: RegExp, max: number): Check<string> =>
  (v) =>
    typeof v === 'string' && v.length <= max && pattern.test(v) ? v : fail();

const number =
  (min: number, max: number): Check<number> =>
  (v) =>
    typeof v === 'number' && v >= min && v <= max ? v : fail();

const pageIndex: Check<number> = (v) => (Number.isInteger(v) ? number(0, 100_000)(v) : fail());

const flag: Check<boolean> = (v) => (typeof v === 'boolean' ? v : fail());

const oneOf =
  <const T extends readonly unknown[]>(...values: T): Check<T[number]> =>
  (v) =>
    values.includes(v) ? (v as T[number]) : fail();

const list =
  <T>(item: Check<T>, max: number): Check<T[]> =>
  (v) =>
    Array.isArray(v) && v.length <= max ? v.map(item) : fail();

const opt =
  <T>(check: Check<T>): Check<T | undefined> =>
  (v) =>
    v === undefined || v === null ? undefined : check(v);

const shape =
  <T>(fields: { [K in keyof T]-?: Check<T[K]> }): Check<T> =>
  (v) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail();
    const source = v as Record<string, unknown>;
    const out: Partial<T> = {};
    for (const key of Object.keys(fields) as Array<keyof T & string>) {
      const value = fields[key](Object.hasOwn(source, key) ? source[key] : undefined);
      if (value !== undefined) out[key] = value;
    }
    return out as T;
  };

const id = text(200);
const coord = number(-100, 100);
const color = matching(/^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d.,%\s]+\))?$/i, 60);
const quarterTurn = oneOf(0, 90, 180, 270);
const userName: Check<string> = (v) => text(40)(v).trim() || fail();

const identity = shape<PeerIdentity>({ peerId: id, userName, color });

const nativeBlock = shape<NativeTextBlock>({
  id,
  pageIndex,
  originalText: text(100_000),
  currentText: text(100_000),
  x: coord,
  y: coord,
  width: coord,
  height: coord,
  fontSizePt: number(0, 5000),
  fontFamily: oneOf('sans', 'serif', 'mono'),
  color,
  bgColor: opt(color),
  bold: flag,
  italic: flag,
  isModified: flag,
  isDeleted: flag,
  rotation: opt(quarterTurn),
  baseline: opt(number(-10, 10)),
});

const overlayObject = shape<PdfOverlayObject>({
  id,
  pageIndex,
  kind: oneOf(
    'text', 'image', 'highlight', 'underline', 'strikeout', 'sticky-note', 'callout', 'freehand', 'line', 'arrow',
    'rect', 'ellipse', 'cloud', 'stamp', 'link', 'redaction', 'signature', 'form-field', 'measurement'
  ),
  x: coord,
  y: coord,
  width: coord,
  height: coord,
  points: opt(list(shape<NormalizedPoint>({ x: coord, y: coord }), 100_000)),
  rotation: opt(quarterTurn),
  text: opt(text(100_000)),
  color,
  fillColor: opt(color),
  strokeWidth: opt(number(0, 1000)),
  opacity: number(0, 1),
  fontSize: opt(number(0, 5000)),
  fontFamily: opt(oneOf('sans', 'serif', 'mono', 'signature')),
  bold: opt(flag),
  italic: opt(flag),
  imageDataUrl: opt(matching(/^data:image\//, 60_000_000)),
  author: opt(text(200)),
  createdAt: opt(text(100)),
  status: opt(oneOf('open', 'accepted', 'rejected', 'resolved')),
  replies: opt(list(shape<CommentReply>({ id, author: text(200), text: text(20_000), createdAt: text(100) }), 1000)),
  stampPreset: opt(
    oneOf('APROBADO', 'CONFIDENCIAL', 'BORRADOR', 'URGENTE', 'PAGADO', 'FIRMAR AQUÍ', 'REVISADO', 'COPIA CONTROLADA')
  ),
  includeTimestamp: opt(flag),
  linkUrl: opt(matching(/^(?!\s*(javascript|data|vbscript|file):)/i, 4000)),
  targetPage: opt(number(-1, 100_000)),
  piiType: opt(text(200)),
  redactionApplied: opt(flag),
  overlayLabel: opt(text(500)),
  fieldName: opt(text(500)),
  fieldType: opt(oneOf('text', 'checkbox', 'dropdown')),
  fieldValue: opt((v) => (typeof v === 'boolean' ? v : text(100_000)(v))),
  fieldOptions: opt(list(text(1000), 1000)),
  required: opt(flag),
  measurementKind: opt(oneOf('distance', 'perimeter', 'area')),
  measuredLabel: opt(text(200)),
  layerName: opt(text(200)),
  visible: opt(flag),
  locked: opt(flag),
});

const objects = list(overlayObject, 50_000);
const blocks = list(nativeBlock, 2_000_000);
const removedIds = list(id, 2_000_000);
const line = text(1000);

const fullSync = shape<FullDocSyncPayload>({
  docName: text(500),
  pdfBase64: text(500_000_000),
  objects,
  nativeTextBlocks: blocks,
  watermark: shape<WatermarkConfig>({
    enabled: flag,
    text: line,
    color,
    opacity: number(0, 1),
    fontSize: number(0, 5000),
    rotation: number(-360, 360),
    tiled: flag,
  }),
  headerFooter: shape<HeaderFooterConfig>({
    enabled: flag,
    headerLeft: line,
    headerCenter: line,
    headerRight: line,
    footerLeft: line,
    footerCenter: line,
    footerRight: line,
    fontSize: number(0, 5000),
    color,
  }),
  bates: shape<BatesConfig>({
    enabled: flag,
    prefix: line,
    startNumber: number(0, 1e12),
    digits: number(0, 30),
    suffix: line,
    position: oneOf('top-right', 'top-left', 'bottom-right', 'bottom-left'),
  }),
  isProtected: opt(flag),
});

const guestEvents: Record<string, Check<RoomEvent>> = {
  cursor: shape({ type: oneOf('cursor'), pageIndex, x: coord, y: coord }),
  changes: shape({
    type: oneOf('changes'),
    objects: shape({ upsert: objects, remove: removedIds }),
    blocks: shape({ upsert: blocks, remove: removedIds }),
  }),
  'presenter-jump': shape({ type: oneOf('presenter-jump'), pageIndex }),
  chat: shape({ type: oneOf('chat'), text: text(4000) }),
};

/** Solo el anfitrión reparte el documento. */
const hostEvents: Record<string, Check<RoomEvent>> = {
  ...guestEvents,
  'full-sync': shape({ type: oneOf('full-sync'), payload: fullSync }),
};

const byType =
  <T>(variants: Record<string, Check<T>>): Check<T> =>
  (v) => {
    const type = (v as { type?: unknown } | null)?.type;
    return typeof type === 'string' && Object.hasOwn(variants, type) ? variants[type](v) : fail();
  };

const guestPacket = byType<GuestPacket>({
  join: shape({ type: oneOf('join'), userName, color }),
  leave: shape({ type: oneOf('leave') }),
  event: shape({ type: oneOf('event'), event: byType(guestEvents) }),
});

const hostPacket = byType<HostPacket>({
  pending: shape({ type: oneOf('pending') }),
  approved: shape({ type: oneOf('approved'), peerId: id }),
  refused: shape({ type: oneOf('refused'), reason: oneOf('rejected', 'full', 'removed', 'closed') }),
  roster: shape({ type: oneOf('roster'), peers: list(identity, 100) }),
  event: shape({ type: oneOf('event'), from: identity, event: byType(hostEvents) }),
});

function parse<T>(raw: unknown, maxLength: number, check: Check<T>): T | null {
  if (typeof raw !== 'string' || raw.length > maxLength) return null;
  try {
    return check(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Antes de la aprobación solo se lee un saludo corto. */
export const parseGuestPacket = (raw: unknown, approved: boolean) =>
  parse(raw, approved ? 200_000_000 : 1000, guestPacket);

export const parseHostPacket = (raw: unknown) => parse(raw, 530_000_000, hostPacket);

// ---------------------------------------------------------------------------
// Códigos de sala
// ---------------------------------------------------------------------------

/** 32 símbolos sin los que se confunden (0/O, 1/I): cada byte da 5 bits exactos. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomSymbols(count: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(count)), (b) => CODE_ALPHABET[b & 31]).join('');
}

export function generateRoomCode(): string {
  const s = randomSymbols(10);
  return `WICER-${s.slice(0, 5)}-${s.slice(5)}`;
}

export const generatePeerId = () => `p-${randomSymbols(16)}`;

/** Admite el código con o sin guiones, espacios o prefijo. Devuelve null si no es un código. */
export function normalizeRoomCode(input: string): string | null {
  const s = input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^WICER(?=.{10}$)/, '');
  return s.length === 10 && [...s].every((c) => CODE_ALPHABET.includes(c)) ? `WICER-${s.slice(0, 5)}-${s.slice(5)}` : null;
}
