import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFObject,
  PDFPage,
  PDFRawStream,
  PDFRef,
  PDFStream,
  decodePDFRawStream,
} from 'pdf-lib';
import { Encodings, Font, FontNames } from '@pdf-lib/standard-fonts';
import { Matrix, applyMatrix, invert, multiply, pageGeometry, pinInheritedAttributes } from './pdfGeometry';

/*
 * Elimina de verdad letras del contenido de una página: recorre el flujo de dibujo, calcula
 * dónde cae cada letra y sustituye las que están en las zonas pedidas por el mismo hueco.
 */

export interface TextRegion {
  /** Caja normalizada (0..1, origen arriba-izquierda) sobre la página visible. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RegionResult {
  removed: number;
  /** Se quitó texto invisible (capa OCR): lo que se ve está en la imagen. */
  removedInvisible: boolean;
  overImage: boolean;
}

// ---------------------------------------------------------------- Léxico

type Token =
  | { t: 'num'; v: number }
  | { t: 'str'; v: Uint8Array }
  | { t: 'name'; v: string }
  | { t: 'arr'; v: Token[] }
  | { t: 'dict'; actualText: [number, number][] }
  | { t: 'op'; v: string };

const isSpace = (c: number) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
const isDelim = (c: number) =>
  c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;
const hexValue = (c: number) =>
  c >= 48 && c <= 57 ? c - 48 : c >= 65 && c <= 70 ? c - 55 : c >= 97 && c <= 102 ? c - 87 : -1;

class Lexer {
  pos = 0;
  constructor(readonly src: Uint8Array) {}

  skipSpace() {
    const { src } = this;
    while (this.pos < src.length) {
      const c = src[this.pos];
      if (isSpace(c)) this.pos++;
      else if (c === 37) while (this.pos < src.length && src[this.pos] !== 10 && src[this.pos] !== 13) this.pos++;
      else break;
    }
  }

  /** Devuelve null al final; `close` marca el cierre de un array o diccionario. */
  next(): Token | 'close' | null {
    this.skipSpace();
    const { src } = this;
    if (this.pos >= src.length) return null;
    const c = src[this.pos];
    if (c === 40) return { t: 'str', v: this.literal() };
    if (c === 60) {
      if (src[this.pos + 1] !== 60) return { t: 'str', v: this.hex() };
      this.pos += 2;
      return this.dict();
    }
    if (c === 62) {
      this.pos += src[this.pos + 1] === 62 ? 2 : 1;
      return 'close';
    }
    if (c === 91) {
      this.pos++;
      const items: Token[] = [];
      for (let tok = this.next(); tok !== null && tok !== 'close'; tok = this.next()) items.push(tok);
      return { t: 'arr', v: items };
    }
    if (c === 93) {
      this.pos++;
      return 'close';
    }
    if (c === 47) {
      this.pos++;
      return { t: 'name', v: this.word().replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) };
    }
    if (isDelim(c)) {
      this.pos++;
      return { t: 'op', v: String.fromCharCode(c) };
    }
    const w = this.word();
    if (/^[+-]*\d*\.?\d*(-\d*)?$/.test(w) && /\d/.test(w)) {
      const n = parseFloat(w.replace(/^[+-]*(?=[+-])/, ''));
      return { t: 'num', v: Number.isFinite(n) ? n : 0 };
    }
    return { t: 'op', v: w };
  }

  private word(): string {
    const start = this.pos;
    while (this.pos < this.src.length && !isSpace(this.src[this.pos]) && !isDelim(this.src[this.pos])) this.pos++;
    let s = '';
    for (let i = start; i < this.pos; i++) s += String.fromCharCode(this.src[i]);
    return s;
  }

  private dict(): Token {
    const actualText: [number, number][] = [];
    for (;;) {
      this.skipSpace();
      const start = this.pos;
      const key = this.next();
      if (key === null || key === 'close') break;
      const value = this.next();
      if (value === null || value === 'close') break;
      if (key.t === 'name' && (key.v === 'ActualText' || key.v === 'Alt' || key.v === 'E')) {
        actualText.push([start, this.pos]);
      } else if (value.t === 'dict') actualText.push(...value.actualText);
    }
    return { t: 'dict', actualText };
  }

  private literal(): Uint8Array {
    const { src } = this;
    const out: number[] = [];
    let depth = 1;
    this.pos++;
    while (this.pos < src.length) {
      let c = src[this.pos++];
      if (c === 92) {
        c = src[this.pos++];
        if (c >= 48 && c <= 55) {
          let n = c - 48;
          for (let i = 0; i < 2 && src[this.pos] >= 48 && src[this.pos] <= 55; i++) n = n * 8 + src[this.pos++] - 48;
          out.push(n & 255);
        } else if (c === 13) {
          if (src[this.pos] === 10) this.pos++;
        } else if (c !== 10) {
          const esc: Record<number, number> = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 };
          out.push(esc[c] ?? c);
        }
        continue;
      }
      if (c === 40) depth++;
      else if (c === 41 && --depth === 0) break;
      out.push(c);
    }
    return Uint8Array.from(out);
  }

  private hex(): Uint8Array {
    const digits: number[] = [];
    this.pos++;
    while (this.pos < this.src.length) {
      const c = this.src[this.pos++];
      if (c === 62) break;
      const v = hexValue(c);
      if (v >= 0) digits.push(v);
    }
    if (digits.length % 2) digits.push(0);
    return Uint8Array.from({ length: digits.length / 2 }, (_, i) => digits[i * 2] * 16 + digits[i * 2 + 1]);
  }

  /** Salta los datos binarios de una imagen incrustada, justo después de `ID`. */
  skipInlineImage() {
    const { src } = this;
    this.pos++;
    for (let i = this.pos; i < src.length - 1; i++) {
      if (src[i] !== 69 || src[i + 1] !== 73 || !isSpace(src[i - 1])) continue;
      if (i + 2 < src.length && !isSpace(src[i + 2])) continue;
      const tail = src.subarray(i + 2, i + 14);
      if (tail.every((c) => isSpace(c) || (c >= 32 && c < 127))) {
        this.pos = i + 2;
        return;
      }
    }
    this.pos = src.length;
  }
}

// ---------------------------------------------------------------- Fuentes

interface GlyphCode {
  length: number;
  /** Avance en unidades de texto para tamaño 1. */
  width: number;
  isSpace: boolean;
}

interface FontReader {
  /** Escritura vertical u otro caso en el que no se sabe dónde cae cada letra. */
  unsupported: boolean;
  read(bytes: Uint8Array, at: number): GlyphCode;
}

const lookupNumber = (d: PDFDict, key: string): number | undefined => {
  const v = d.lookup(PDFName.of(key));
  return v instanceof PDFNumber ? v.asNumber() : undefined;
};
const nameText = (v: PDFObject | undefined) => (v instanceof PDFName ? v.decodeText() : '');

function streamBytes(s: PDFStream): Uint8Array {
  return s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s.getContents();
}

function standardFont(baseFont: string): Font {
  const n = baseFont.toLowerCase();
  const bold = /bold|black|heavy|demi/.test(n);
  const italic = /italic|oblique/.test(n);
  const pick = (r: FontNames, b: FontNames, i: FontNames, bi: FontNames) =>
    Font.load(bold ? (italic ? bi : b) : italic ? i : r);
  if (n.includes('symbol')) return Font.load(FontNames.Symbol);
  if (n.includes('dingbats')) return Font.load(FontNames.ZapfDingbats);
  if (/courier|mono|consol/.test(n)) {
    return pick(FontNames.Courier, FontNames.CourierBold, FontNames.CourierOblique, FontNames.CourierBoldOblique);
  }
  if (/times|serif|roman|georgia|garamond/.test(n) && !n.includes('sans')) {
    return pick(FontNames.TimesRoman, FontNames.TimesRomanBold, FontNames.TimesRomanItalic, FontNames.TimesRomanBoldItalic);
  }
  return pick(FontNames.Helvetica, FontNames.HelveticaBold, FontNames.HelveticaOblique, FontNames.HelveticaBoldOblique);
}

function simpleFont(dict: PDFDict): FontReader {
  const isType3 = nameText(dict.lookup(PDFName.of('Subtype'))) === 'Type3';
  const matrix = dict.lookup(PDFName.of('FontMatrix'));
  const m0 = isType3 && matrix instanceof PDFArray ? matrix.lookup(0) : undefined;
  const unit = m0 instanceof PDFNumber ? m0.asNumber() : 0.001;
  const widths = dict.lookup(PDFName.of('Widths'));
  const first = lookupNumber(dict, 'FirstChar') ?? 0;
  const descriptor = dict.lookup(PDFName.of('FontDescriptor'));
  const missing = descriptor instanceof PDFDict ? (lookupNumber(descriptor, 'MissingWidth') ?? 0) : 0;
  let widthOf: (code: number) => number;

  if (widths instanceof PDFArray) {
    widthOf = (code) => {
      const i = code - first;
      const w = i >= 0 && i < widths.size() ? widths.lookup(i) : undefined;
      return w instanceof PDFNumber ? w.asNumber() : missing;
    };
  } else {
    const baseFont = nameText(dict.lookup(PDFName.of('BaseFont')));
    const font = standardFont(baseFont);
    const table = /symbol/i.test(baseFont)
      ? Encodings.Symbol
      : /dingbats/i.test(baseFont)
        ? Encodings.ZapfDingbats
        : Encodings.WinAnsi;
    const names = new Map<number, string>();
    for (const cp of table.supportedCodePoints) {
      const g = table.encodeUnicodeCodePoint(cp);
      names.set(g.code, g.name);
    }
    const encoding = dict.lookup(PDFName.of('Encoding'));
    const diffs = encoding instanceof PDFDict ? encoding.lookup(PDFName.of('Differences')) : undefined;
    if (diffs instanceof PDFArray) {
      let code = 0;
      for (let i = 0; i < diffs.size(); i++) {
        const d = diffs.lookup(i);
        if (d instanceof PDFNumber) code = d.asNumber();
        else if (d instanceof PDFName) names.set(code++, d.decodeText());
      }
    }
    widthOf = (code) => font.getWidthOfGlyph(names.get(code) ?? '') ?? 500;
  }
  return {
    unsupported: false,
    read: (bytes, at) => ({ length: 1, width: widthOf(bytes[at]) * unit, isSpace: bytes[at] === 32 }),
  };
}

interface CMap {
  spaces: { length: number; lo: number; hi: number }[];
  toCid(code: number): number;
  vertical: boolean;
}

function parseCMap(bytes: Uint8Array): CMap {
  const lexer = new Lexer(bytes);
  const spaces: CMap['spaces'] = [];
  const ranges: [number, number, number][] = [];
  let vertical = false;
  let operands: Token[] = [];
  const num = (t: Token | undefined) =>
    t?.t === 'str' ? t.v.reduce((n, b) => n * 256 + b, 0) : t?.t === 'num' ? t.v : 0;
  for (let tok = lexer.next(); tok !== null; tok = lexer.next()) {
    if (tok === 'close') continue;
    if (tok.t !== 'op') {
      operands.push(tok);
      continue;
    }
    if (tok.v === 'endcodespacerange') {
      for (let i = 0; i + 1 < operands.length; i += 2) {
        const lo = operands[i];
        spaces.push({ length: lo.t === 'str' ? lo.v.length : 2, lo: num(lo), hi: num(operands[i + 1]) });
      }
    } else if (tok.v === 'endcidrange') {
      for (let i = 0; i + 2 < operands.length; i += 3) {
        ranges.push([num(operands[i]), num(operands[i + 1]), num(operands[i + 2])]);
      }
    } else if (tok.v === 'endcidchar') {
      for (let i = 0; i + 1 < operands.length; i += 2) {
        ranges.push([num(operands[i]), num(operands[i]), num(operands[i + 1])]);
      }
    } else if (tok.v === 'def') {
      const key = operands[operands.length - 2];
      if (key?.t === 'name' && key.v === 'WMode') vertical = num(operands[operands.length - 1]) === 1;
    }
    operands = [];
  }
  return {
    spaces,
    vertical,
    toCid: (code) => {
      const r = ranges.find(([lo, hi]) => code >= lo && code <= hi);
      return r ? r[2] + code - r[0] : 0;
    },
  };
}

function compositeFont(dict: PDFDict): FontReader {
  const kids = dict.lookup(PDFName.of('DescendantFonts'));
  const cidFont = kids instanceof PDFArray ? kids.lookup(0) : undefined;
  const encoding = dict.lookup(PDFName.of('Encoding'));
  const encodingName = nameText(encoding);
  const cmap = encoding instanceof PDFStream ? parseCMap(streamBytes(encoding)) : null;
  const widths = new Map<number, number>();
  const defaultWidth = cidFont instanceof PDFDict ? (lookupNumber(cidFont, 'DW') ?? 1000) : 1000;
  const w = cidFont instanceof PDFDict ? cidFont.lookup(PDFName.of('W')) : undefined;
  if (w instanceof PDFArray) {
    const at = (a: PDFArray, i: number) => {
      const v = a.lookup(i);
      return v instanceof PDFNumber ? v.asNumber() : 0;
    };
    for (let i = 0; i < w.size(); ) {
      const start = at(w, i);
      const second = w.lookup(i + 1);
      if (second instanceof PDFArray) {
        for (let j = 0; j < second.size(); j++) widths.set(start + j, at(second, j));
        i += 2;
      } else {
        const end = Math.min(at(w, i + 1), 65535);
        for (let cid = start; cid <= end; cid++) widths.set(cid, at(w, i + 2));
        i += 3;
      }
    }
  }
  const vertical = cmap?.vertical || /(^|-)V$/.test(encodingName);
  // Los CMap predefinidos (CJK) no van en el archivo: no se puede saber qué letra es cada código.
  return {
    unsupported: vertical || (!cmap && encodingName !== 'Identity-H'),
    read: (bytes, at) => {
      if (cmap?.spaces.length) {
        for (let length = 1, code = 0; length <= 4 && at + length <= bytes.length; length++) {
          code = code * 256 + bytes[at + length - 1];
          if (cmap.spaces.some((s) => s.length === length && code >= s.lo && code <= s.hi)) {
            const width = (widths.get(cmap.toCid(code)) ?? defaultWidth) / 1000;
            return { length, width, isSpace: length === 1 && code === 32 };
          }
        }
      }
      const code = bytes[at] * 256 + (bytes[at + 1] ?? 0);
      const cid = cmap ? cmap.toCid(code) : code;
      return { length: 2, width: (widths.get(cid) ?? defaultWidth) / 1000, isSpace: false };
    },
  };
}

// ---------------------------------------------------------------- Intérprete

interface GState {
  ctm: Matrix;
  font: FontReader | null;
  size: number;
  tc: number;
  tw: number;
  th: number;
  leading: number;
  rise: number;
  mode: number;
}

interface Edit {
  start: number;
  end: number;
  text: string;
}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const MAX_DEPTH = 12;

function applyEdits(src: Uint8Array, edits: Edit[]): Uint8Array {
  const parts: Uint8Array[] = [];
  let at = 0;
  for (const e of edits.sort((a, b) => a.start - b.start)) {
    if (e.start < at) continue;
    parts.push(src.subarray(at, e.start), Uint8Array.from(e.text, (c) => c.charCodeAt(0)));
    at = e.end;
  }
  parts.push(src.subarray(at));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const fmt = (n: number) => String(Math.round(n * 1e4) / 1e4).replace(/e.*/, '');
const toHex = (b: Uint8Array) => `<${Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('')}>`;

export function removeTextInRegions(doc: PDFDocument, page: PDFPage, regions: TextRegion[]): RegionResult[] {
  const { context } = doc;
  const { pw, ph, toUser } = pageGeometry(page);
  const toVisible = invert(toUser);
  const results: RegionResult[] = regions.map(() => ({ removed: 0, removedInvisible: false, overImage: false }));
  const fonts = new Map<PDFDict, FontReader>();

  const visiblePoint = (m: Matrix, x: number, y: number): [number, number] => {
    const [ux, uy] = applyMatrix(m, x, y);
    const [vx, vy] = applyMatrix(toVisible, ux, uy);
    return [vx / pw, 1 - vy / ph];
  };

  const noteImage = (ctm: Matrix) => {
    const pts = [visiblePoint(ctm, 0, 0), visiblePoint(ctm, 1, 0), visiblePoint(ctm, 0, 1), visiblePoint(ctm, 1, 1)];
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    regions.forEach((r, i) => {
      const cx = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      if (cx >= Math.min(...xs) && cx <= Math.max(...xs) && cy >= Math.min(...ys) && cy <= Math.max(...ys)) {
        results[i].overImage = true;
      }
    });
  };

  const fontReader = (dict: PDFObject | undefined): FontReader | null => {
    if (!(dict instanceof PDFDict)) return null;
    let reader = fonts.get(dict);
    if (!reader) {
      reader = nameText(dict.lookup(PDFName.of('Subtype'))) === 'Type0' ? compositeFont(dict) : simpleFont(dict);
      fonts.set(dict, reader);
    }
    return reader;
  };

  const resource = (res: PDFDict | undefined, kind: string, name: string): PDFObject | undefined => {
    const group = res?.lookup(PDFName.of(kind));
    return group instanceof PDFDict ? group.lookup(PDFName.of(name)) : undefined;
  };

  /** Devuelve el flujo ya limpio, o null si no había nada que quitar. */
  const run = (
    src: Uint8Array,
    resources: PDFDict | undefined,
    initial: GState,
    addXObject: (ref: PDFRef) => string,
    depth: number
  ): Uint8Array | null => {
    const lexer = new Lexer(src);
    const edits: Edit[] = [];
    const actualTexts: [number, number][] = [];
    const saved: GState[] = [];
    let gs = { ...initial };
    let tm = IDENTITY;
    let tlm = IDENTITY;
    let operands: Token[] = [];
    let start = 0;
    let removedHere = false;

    const num = (i: number) => {
      const t = operands[i];
      return t?.t === 'num' ? t.v : 0;
    };
    const matrixOperand = (): Matrix => [num(0), num(1), num(2), num(3), num(4), num(5)];
    const newLine = (tx: number, ty: number) => {
      tlm = multiply([1, 0, 0, 1, tx, ty], tlm);
      tm = tlm;
    };
    const advance = (tx: number) => {
      tm = multiply([1, 0, 0, 1, tx, 0], tm);
    };

    /** Procesa un Tj/TJ; devuelve los elementos TJ si hubo que quitar algo. */
    const show = (items: Token[]): string | null => {
      const font = gs.font;
      if (!font) return null;
      const out: string[] = [];
      let changed = false;
      for (const item of items) {
        if (item.t === 'num') {
          advance((-item.v / 1000) * gs.size * gs.th);
          out.push(fmt(item.v));
          continue;
        }
        if (item.t !== 'str') continue;
        const bytes = item.v;
        let keepFrom = 0;
        for (let i = 0; i < bytes.length; ) {
          const g = font.read(bytes, i);
          const adv = g.width * gs.size + gs.tc + (g.isSpace ? gs.tw : 0);
          if (!font.unsupported && gs.size !== 0) {
            const trm = multiply(tm, gs.ctm);
            const [vx, vy] = visiblePoint(trm, (g.width * gs.size * gs.th) / 2, gs.rise + gs.size * 0.3);
            const hit = regions.findIndex(
              (r) => vx >= r.x && vx <= r.x + r.width && vy >= r.y && vy <= r.y + r.height
            );
            if (hit !== -1) {
              results[hit].removed++;
              if (gs.mode === 3 || gs.mode === 7) results[hit].removedInvisible = true;
              if (i > keepFrom) out.push(toHex(bytes.subarray(keepFrom, i)));
              out.push(fmt((-adv / gs.size) * 1000));
              keepFrom = i + g.length;
              changed = true;
            }
          }
          advance(adv * gs.th);
          i += g.length;
        }
        if (keepFrom < bytes.length) out.push(toHex(bytes.subarray(keepFrom)));
      }
      return changed ? `[${out.join(' ')}] TJ` : null;
    };

    const replaceShow = (items: Token[], prefix: string) => {
      const replacement = show(items);
      if (replacement === null) return;
      removedHere = true;
      edits.push({ start, end: lexer.pos, text: `${prefix}${replacement}` });
    };

    for (;;) {
      lexer.skipSpace();
      if (operands.length === 0) start = lexer.pos;
      const tok = lexer.next();
      if (tok === null) break;
      if (tok === 'close') continue;
      if (tok.t !== 'op') {
        if (tok.t === 'dict') actualTexts.push(...tok.actualText);
        operands.push(tok);
        continue;
      }
      switch (tok.v) {
        case 'true':
        case 'false':
        case 'null':
          operands.push({ t: 'name', v: tok.v });
          continue;
        case 'q':
          saved.push({ ...gs });
          break;
        case 'Q':
          gs = saved.pop() ?? gs;
          break;
        case 'cm':
          gs.ctm = multiply(matrixOperand(), gs.ctm);
          break;
        case 'BT':
          tm = IDENTITY;
          tlm = IDENTITY;
          break;
        case 'Tc':
          gs.tc = num(0);
          break;
        case 'Tw':
          gs.tw = num(0);
          break;
        case 'Tz':
          gs.th = num(0) / 100;
          break;
        case 'TL':
          gs.leading = num(0);
          break;
        case 'Ts':
          gs.rise = num(0);
          break;
        case 'Tr':
          gs.mode = num(0);
          break;
        case 'Tf': {
          const name = operands[0];
          gs.font = name?.t === 'name' ? fontReader(resource(resources, 'Font', name.v)) : null;
          gs.size = num(1);
          break;
        }
        case 'gs': {
          const name = operands[0];
          const ext = name?.t === 'name' ? resource(resources, 'ExtGState', name.v) : undefined;
          const f = ext instanceof PDFDict ? ext.lookup(PDFName.of('Font')) : undefined;
          if (f instanceof PDFArray) {
            gs.font = fontReader(f.lookup(0));
            const size = f.lookup(1);
            if (size instanceof PDFNumber) gs.size = size.asNumber();
          }
          break;
        }
        case 'Td':
          newLine(num(0), num(1));
          break;
        case 'TD':
          gs.leading = -num(1);
          newLine(num(0), num(1));
          break;
        case 'Tm':
          tlm = matrixOperand();
          tm = tlm;
          break;
        case 'T*':
          newLine(0, -gs.leading);
          break;
        case 'Tj':
          replaceShow(operands, '');
          break;
        case 'TJ':
          replaceShow(operands[0]?.t === 'arr' ? operands[0].v : [], '');
          break;
        case "'":
          newLine(0, -gs.leading);
          replaceShow(operands, 'T* ');
          break;
        case '"':
          gs.tw = num(0);
          gs.tc = num(1);
          newLine(0, -gs.leading);
          replaceShow(operands.slice(2), `${fmt(gs.tw)} Tw ${fmt(gs.tc)} Tc T* `);
          break;
        case 'ID':
          lexer.skipInlineImage();
          noteImage(gs.ctm);
          break;
        case 'Do': {
          const name = operands[0];
          const form = name?.t === 'name' ? resource(resources, 'XObject', name.v) : undefined;
          if (!(form instanceof PDFStream)) break;
          const subtype = nameText(form.dict.lookup(PDFName.of('Subtype')));
          if (subtype === 'Image') noteImage(gs.ctm);
          if (subtype !== 'Form' || depth >= MAX_DEPTH) break;
          const fm = form.dict.lookup(PDFName.of('Matrix'));
          const values = fm instanceof PDFArray ? fm.asArray().map((_, i) => fm.lookup(i)) : [];
          const own = (
            values.length === 6 ? values.map((v) => (v instanceof PDFNumber ? v.asNumber() : 0)) : IDENTITY
          ) as Matrix;
          const formRes = form.dict.lookup(PDFName.of('Resources'));
          // Se copia el formulario: puede estar repetido en otras páginas que no se han tocado.
          const dict = form.dict.clone(context);
          const cleaned = run(
            streamBytes(form),
            formRes instanceof PDFDict ? formRes : resources,
            { ...gs, ctm: multiply(own, gs.ctm) },
            xObjectAdder(dict, resources),
            depth + 1
          );
          if (cleaned) {
            const ref = context.register(flate(cleaned, dict));
            edits.push({ start, end: lexer.pos, text: `/${addXObject(ref)} Do` });
          }
          break;
        }
      }
      operands = [];
    }

    if (edits.length === 0) return null;
    // El texto alternativo repetiría lo que se acaba de quitar.
    if (removedHere) for (const [s, e] of actualTexts) edits.push({ start: s, end: e, text: ' ' });
    return applyEdits(src, edits);
  };

  const flate = (bytes: Uint8Array, base?: PDFDict): PDFRawStream => {
    const fresh = context.flateStream(bytes);
    if (!base) return fresh;
    base.delete(PDFName.of('DecodeParms'));
    for (const [k, v] of fresh.dict.entries()) base.set(k, v);
    return PDFRawStream.of(base, fresh.contents);
  };

  /** Añade XObjects a una copia propia de los recursos, sin tocar los compartidos. */
  const xObjectAdder = (owner: PDFDict, inherited?: PDFDict) => {
    let group: PDFDict | null = null;
    return (ref: PDFRef): string => {
      if (!group) {
        const current = owner.lookup(PDFName.of('Resources'));
        const res = current instanceof PDFDict ? current.clone(context) : (inherited?.clone(context) ?? context.obj({}));
        const old = res.lookup(PDFName.of('XObject'));
        group = old instanceof PDFDict ? old.clone(context) : context.obj({});
        res.set(PDFName.of('XObject'), group);
        owner.set(PDFName.of('Resources'), res);
      }
      let n = 1;
      while (group.has(PDFName.of(`WicerFx${n}`))) n++;
      group.set(PDFName.of(`WicerFx${n}`), ref);
      return `WicerFx${n}`;
    };
  };

  pinInheritedAttributes(page);
  const contents = page.node.lookup(PDFName.of('Contents'));
  const streams =
    contents instanceof PDFArray ? contents.asArray().map((_, i) => contents.lookup(i)) : contents ? [contents] : [];
  const chunks = streams.filter((s): s is PDFStream => s instanceof PDFStream).map(streamBytes);
  const src = new Uint8Array(chunks.reduce((n, c) => n + c.length + 1, 0));
  let offset = 0;
  for (const c of chunks) {
    src.set(c, offset);
    offset += c.length;
    src[offset++] = 10;
  }
  const resources = page.node.lookup(PDFName.of('Resources'));
  const cleaned = run(
    src,
    resources instanceof PDFDict ? resources : undefined,
    { ctm: IDENTITY, font: null, size: 0, tc: 0, tw: 0, th: 1, leading: 0, rise: 0, mode: 0 },
    xObjectAdder(page.node),
    0
  );
  if (cleaned) {
    page.node.set(PDFName.of('Contents'), context.register(flate(cleaned)));
    // Copias del contenido original que guardan algunos programas.
    page.node.delete(PDFName.of('Thumb'));
    page.node.delete(PDFName.of('PieceInfo'));
  }
  return results;
}

/** Quita los textos alternativos de la estructura de accesibilidad, que duplican el contenido. */
export function stripStructureText(doc: PDFDocument) {
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict)) continue;
    if (obj.has(PDFName.of('S')) && obj.has(PDFName.of('P'))) {
      obj.delete(PDFName.of('ActualText'));
      obj.delete(PDFName.of('E'));
    }
    if (obj.has(PDFName.of('MCID'))) obj.delete(PDFName.of('ActualText'));
  }
}
