import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToolPage } from '../build/pages';
import { type EndReason, GuestRoom, HostRoom, type LinkHandlers, type RoomLink } from '../src/services/room';
import {
  type FullDocSyncPayload,
  type PeerIdentity,
  type RoomEvent,
  generateRoomCode,
  normalizeRoomCode,
  parseGuestPacket,
  parseHostPacket,
} from '../src/services/roomProtocol';
import { applyItems, diffItems } from '../src/services/roomSync';
import { computeSha256Hex, parseSha256 } from '../src/services/securityAndPii';
import { SEO_TOOL_ROUTES } from '../src/services/seoRoutes';
import type { NativeTextBlock, PdfOverlayObject } from '../src/types/pdf';

const note = (extra: Partial<PdfOverlayObject> = {}): PdfOverlayObject => ({
  id: 'o1',
  pageIndex: 0,
  kind: 'sticky-note',
  x: 0.1,
  y: 0.1,
  width: 0.2,
  height: 0.1,
  color: '#0071e3',
  opacity: 1,
  ...extra,
});

const block: NativeTextBlock = {
  id: 'b1',
  pageIndex: 0,
  originalText: 'Hola',
  currentText: 'Hola',
  x: 0.1,
  y: 0.1,
  width: 0.2,
  height: 0.02,
  fontSizePt: 11,
  fontFamily: 'sans',
  color: '#111827',
  bold: false,
  italic: false,
  isModified: false,
  isDeleted: false,
};

const noBlocks = { upsert: [], remove: [] };
const changes = (object: unknown) => ({ type: 'changes', objects: { upsert: [object], remove: [] }, blocks: noBlocks });
const fromGuest = (event: unknown) => parseGuestPacket(JSON.stringify({ type: 'event', event }), true);

describe('código de sala', () => {
  it('es largo, distinto cada vez y se reconoce escrito de varias formas', () => {
    const codes = new Set(Array.from({ length: 500 }, generateRoomCode));
    expect(codes.size).toBe(500);
    for (const code of codes) {
      expect(code).toMatch(/^WICER-[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
      expect(normalizeRoomCode(code)).toBe(code);
      expect(normalizeRoomCode(` ${code.toLowerCase().replace(/-/g, ' ')} `)).toBe(code);
      expect(normalizeRoomCode(code.slice(6))).toBe(code);
    }
  });

  it('rechaza los códigos cortos antiguos y los símbolos que no se usan', () => {
    for (const bad of ['', 'WICER-8K2P4M', 'WICER-ABCDE-ABCD0', 'WICER-ABCDE-ABCDEF']) {
      expect(normalizeRoomCode(bad)).toBeNull();
    }
  });
});

describe('mensajes de la sala', () => {
  it('conserva lo válido y quita lo que no está previsto', () => {
    const packet = fromGuest(changes({ ...note(), onload: 'x' }));
    expect(packet).toEqual({ type: 'event', event: changes(note()) });
  });

  it('descarta valores peligrosos o imposibles', () => {
    const bad = [
      { linkUrl: 'javascript:alert(1)' },
      { linkUrl: ' JavaScript:alert(1)' },
      { imageDataUrl: 'https://ejemplo.com/rastreo.png' },
      { color: 'red;background:url(https://ejemplo.com)' },
      { x: 1e9 },
      { kind: 'script' },
      { pageIndex: 1.5 },
      { opacity: '1' },
    ];
    for (const extra of bad) expect(fromGuest(changes({ ...note(), ...extra })), JSON.stringify(extra)).toBeNull();
    expect(fromGuest(changes(note({ linkUrl: 'https://ejemplo.com' })))).not.toBeNull();
  });

  it('un invitado no puede repartir documentos ni hacerse pasar por el anfitrión', () => {
    expect(fromGuest({ type: 'full-sync', payload: {} })).toBeNull();
    expect(parseGuestPacket(JSON.stringify({ type: 'approved', peerId: 'x' }), true)).toBeNull();
    expect(parseHostPacket('{"type":"__proto__"}')).toBeNull();
    expect(parseHostPacket('no es json')).toBeNull();
    expect(parseGuestPacket({ type: 'leave' }, true)).toBeNull();
  });

  it('antes de aprobar solo se leen mensajes cortos', () => {
    const long = JSON.stringify({ type: 'join', userName: 'Ana', color: '#000', relleno: 'x'.repeat(2000) });
    expect(parseGuestPacket(long, false)).toBeNull();
  });

  it('acepta un documento completo', () => {
    const payload: FullDocSyncPayload = {
      docName: 'a.pdf',
      pdfBase64: 'JVBERg==',
      objects: [note()],
      nativeTextBlocks: [block],
      watermark: { enabled: false, text: '', color: '#64748b', opacity: 0.2, fontSize: 54, rotation: -45, tiled: true },
      headerFooter: {
        enabled: false,
        headerLeft: '',
        headerCenter: '',
        headerRight: '',
        footerLeft: '',
        footerCenter: '',
        footerRight: '',
        fontSize: 9,
        color: '#475569',
      },
      bates: { enabled: false, prefix: '', startNumber: 1, digits: 6, suffix: '', position: 'top-right' },
    };
    const from = { peerId: 'h', userName: 'Ana', color: '#000' };
    const packet = { type: 'event', from, event: { type: 'full-sync', payload } };
    expect(parseHostPacket(JSON.stringify(packet))).toEqual(packet);
  });
});

describe('cambios compartidos', () => {
  it('envía solo lo que cambia y al aplicarlo queda igual', () => {
    const before = [note({ id: 'a' }), note({ id: 'b' }), note({ id: 'c' })];
    const after = [before[0], { ...before[1], x: 0.5 }, note({ id: 'd' })];
    const change = diffItems(before, after);
    expect(change.upsert.map((o) => o.id)).toEqual(['b', 'd']);
    expect(change.remove).toEqual(['c']);
    expect(applyItems(before, change)).toEqual(after);
  });

  it('no pisa lo que otro ha hecho a la vez', () => {
    const base = [note({ id: 'a' })];
    const mine = [...base, note({ id: 'mio' })];
    const theirs = diffItems(base, [...base, note({ id: 'suyo' })]);
    expect(applyItems(mine, theirs).map((o) => o.id)).toEqual(['a', 'mio', 'suyo']);
  });
});

describe('sala: entrada solo con permiso', () => {
  const chat = (text: string): RoomEvent => ({ type: 'chat', text });

  function openRoom() {
    const log = {
      requests: [] as PeerIdentity[],
      roster: [] as PeerIdentity[],
      events: [] as Array<[string, RoomEvent]>,
      approved: [] as string[],
    };
    const host = new HostRoom(
      { peerId: 'anfitrion', userName: 'Ana', color: '#000' },
      {
        requests: (r) => (log.requests = r),
        roster: (r) => (log.roster = r),
        approved: (id) => log.approved.push(id),
        event: (event, from) => log.events.push([from.userName, event]),
      }
    );
    return { host, log };
  }

  function joinAs(host: HostRoom, userName: string) {
    const seen = {
      events: [] as Array<[string, RoomEvent]>,
      roster: [] as string[],
      ended: null as EndReason | null,
      raw: [] as string[],
    };
    const guest = new GuestRoom(
      { userName, color: '#123456' },
      {
        pending: () => {},
        approved: () => {},
        roster: (o) => (seen.roster = o.map((p) => p.userName)),
        event: (event, from) => seen.events.push([from.userName, event]),
        ended: (reason) => (seen.ended = reason),
      }
    );
    let toGuest: LinkHandlers | null = null;
    const waiting: string[] = [];
    const toHost = host.connect({
      send: (data) => {
        seen.raw.push(data);
        if (toGuest) toGuest.receive(data);
        else waiting.push(data);
      },
      close: () => {},
    });
    toGuest = guest.connect({ send: (data) => toHost.receive(data), close: () => {} });
    waiting.forEach((data) => toGuest?.receive(data));
    return { guest, seen, toHost };
  }

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('quien espera no recibe ni envía nada', () => {
    const { host, log } = openRoom();
    const eve = joinAs(host, 'Eva');
    expect(log.requests.map((r) => r.userName)).toEqual(['Eva']);

    host.broadcast(chat('secreto'));
    eve.toHost.receive(JSON.stringify({ type: 'event', event: chat('hola') }));
    expect(eve.seen.raw).toEqual(['{"type":"pending"}']);
    expect(log.events).toEqual([]);

    host.reject(log.requests[0].peerId);
    expect(eve.seen.ended).toBe('rejected');
    expect(log.requests).toEqual([]);
    eve.toHost.receive(JSON.stringify({ type: 'join', userName: 'Eva', color: '#000' }));
    expect(log.requests).toEqual([]);
  });

  it('una vez dentro, el anfitrión firma cada mensaje con su autor real', () => {
    const { host, log } = openRoom();
    const [luis, mar] = ['Luis', 'Mar'].map((name) => {
      const g = joinAs(host, name);
      host.approve(log.requests[0].peerId);
      return g;
    });
    expect(luis.seen.roster).toEqual(['Ana', 'Mar']);

    luis.toHost.receive(
      JSON.stringify({ type: 'event', from: { userName: 'Ana' }, event: { ...chat('hola'), userName: 'Ana' } })
    );
    expect(log.events).toEqual([['Luis', chat('hola')]]);
    expect(mar.seen.events).toEqual([['Luis', chat('hola')]]);
    expect(luis.seen.events).toEqual([]);

    host.remove(log.approved[0]);
    expect(luis.seen.ended).toBe('removed');
    expect(mar.seen.roster).toEqual(['Ana']);
    luis.toHost.receive(JSON.stringify({ type: 'event', event: chat('sigo aquí') }));
    expect(log.events).toHaveLength(1);

    host.close();
    expect(mar.seen.ended).toBe('closed');
  });

  it('da un color distinto a cada participante', () => {
    const { host, log } = openRoom();
    for (const name of ['Luis', 'Mar', 'Eva']) {
      joinAs(host, name);
      host.approve(log.requests[0].peerId);
    }
    expect(new Set(log.roster.map((p) => p.color)).size).toBe(3);
  });

  it('avisa cuando alguien sale o se corta la conexión', () => {
    const { host, log } = openRoom();
    const a = joinAs(host, 'Luis');
    host.approve(log.requests[0].peerId);
    a.guest.leave();
    expect(log.roster).toEqual([]);

    const b = joinAs(host, 'Mar');
    b.toHost.closed();
    expect(log.requests).toEqual([]);
  });

  it('limita las solicitudes y corta a quien no se identifica', () => {
    const { host, log } = openRoom();
    const all = Array.from({ length: 7 }, (_, i) => joinAs(host, `P${i}`));
    expect(log.requests).toHaveLength(5);
    expect(all.map((g) => g.seen.ended).filter((r) => r === 'full')).toHaveLength(2);

    const close = vi.fn();
    const link: RoomLink = { send: vi.fn(), close };
    openRoom().host.connect(link);
    vi.advanceTimersByTime(10_001);
    expect(close).toHaveBeenCalledOnce();
  });
});

describe('huella del archivo', () => {
  it('es la SHA-256 estándar y cambia con un solo dato', async () => {
    const abc = new TextEncoder().encode('abc');
    const hash = await computeSha256Hex(abc);
    expect(hash).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await computeSha256Hex(new TextEncoder().encode('abd'))).not.toBe(hash);
    expect(parseSha256(`${hash.toUpperCase()}  contrato.pdf\n`)).toBe(hash);
    expect(parseSha256(hash.slice(1))).toBeNull();
    expect(parseSha256(`${hash}0`)).toBeNull();
  });
});

describe('páginas propias', () => {
  const index = readFileSync('index.html', 'utf8');

  it('cada ruta tiene su título, descripción y dirección', () => {
    expect(SEO_TOOL_ROUTES).toHaveLength(12);
    const titles = new Set<string>();
    for (const route of SEO_TOOL_ROUTES) {
      const html = renderToolPage(index, route);
      const title = /<title>([^<]+)<\/title>/.exec(html)?.[1] ?? '';
      titles.add(title);
      expect(html).toContain(`<link rel="canonical" href="https://pdf.wicer.app${route.path}"`);
      expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    }
    expect(titles.size).toBe(12);
  });

  it('la app no pide nada a otros servidores, salvo el contador de visitas', () => {
    expect(index).not.toMatch(/(src|href)="https?:\/\/(?!pdf\.wicer\.app)/);
    const csp = JSON.stringify(JSON.parse(readFileSync('vercel.json', 'utf8')));
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect([...new Set(csp.match(/(https|wss):\/\/[^\s;"]+/g))]).toEqual([
      'https://static.cloudflareinsights.com/beacon.min.js',
      'https://0.peerjs.com',
      'wss://0.peerjs.com',
      'https://cloudflareinsights.com',
    ]);
  });

  it('el contador solo carga en la web publicada, sin la marca propia ni códigos de sala', () => {
    const counts = (url: string, cookie = '') => {
      const added: unknown[] = [];
      const { hostname, search } = new URL(url);
      const document = {
        cookie,
        createElement: () => ({ setAttribute: () => {} }),
        head: { appendChild: (el: unknown) => added.push(el) },
      };
      new Function('location', 'document', readFileSync('public/visits.js', 'utf8'))({ hostname, search }, document);
      return added.length === 1;
    };
    expect(index).toContain('<script src="/visits.js" defer></script>');
    expect(counts('https://pdf.wicer.app/')).toBe(true);
    expect(counts('https://pdf.wicer.app/unir-pdf?utm_source=x', 'a=1; no_contar=0')).toBe(true);
    expect(counts('https://pdf.wicer.app/', 'a=1; no_contar=1')).toBe(false);
    expect(counts('https://pdf.wicer.app/?room=ABC')).toBe(false);
    expect(counts('http://localhost:4173/')).toBe(false);
    expect(counts('https://wicer-pdf-prueba.vercel.app/')).toBe(false);
  });
});
