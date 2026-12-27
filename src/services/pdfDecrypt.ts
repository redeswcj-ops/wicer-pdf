import { cbc } from '@noble/ciphers/aes';
import { md5 } from '@noble/hashes/legacy';
import { sha256, sha384, sha512 } from '@noble/hashes/sha2';
import {
  PDFArray,
  PDFBool,
  PDFContext,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFObject,
  PDFObjectStreamParser,
  PDFParser,
  PDFRawStream,
  PDFRef,
  PDFString,
} from 'pdf-lib';

/**
 * Descifrado estándar ISO 32000 (RC4 40-128, AES-128 y AES-256 R5/R6).
 * pdf-lib no sabe abrir PDF cifrados, así que se interceptan los objetos según se leen,
 * se descifran y solo entonces se despliegan los flujos de objetos comprimidos.
 */
export class WrongPasswordError extends Error {
  constructor() {
    super('Contraseña incorrecta.');
    this.name = 'WrongPasswordError';
  }
}

type Method = 'none' | 'rc4' | 'aes128' | 'aes256';

const PAD = Uint8Array.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08, 0x2e, 0x2e, 0x00,
  0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

const N = (s: string) => PDFName.of(s);

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const s = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = new Uint8Array(data.length);
  for (let k = 0, i = 0, j = 0; k < data.length; k++) {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    out[k] = data[k] ^ s[(s[i] + s[j]) & 255];
  }
  return out;
}

function aesCbcDecrypt(key: Uint8Array, data: Uint8Array): Uint8Array {
  if (data.length < 32) return new Uint8Array(0);
  const usable = data.length - (data.length % 16);
  const plain = cbc(key, data.slice(0, 16), { disablePadding: true }).decrypt(data.slice(16, usable));
  const pad = plain[plain.length - 1];
  return pad >= 1 && pad <= 16 ? plain.slice(0, plain.length - pad) : plain;
}

const xorKey = (key: Uint8Array, n: number) => key.map((b) => b ^ n);

function passwordBytesLegacy(password: string): Uint8Array {
  const raw = Uint8Array.from([...password].map((c) => (c.codePointAt(0) ?? 63) & 255));
  return concat(raw, PAD).slice(0, 32);
}

/** Algoritmo 2.B de ISO 32000-2. */
function hashR6(password: Uint8Array, salt: Uint8Array, udata: Uint8Array): Uint8Array {
  let k = sha256(concat(password, salt, udata));
  for (let round = 0; ; round++) {
    const unit = concat(password, k, udata);
    const k1 = new Uint8Array(unit.length * 64);
    for (let i = 0; i < 64; i++) k1.set(unit, i * unit.length);
    const e = cbc(k.slice(0, 16), k.slice(16, 32), { disablePadding: true }).encrypt(k1);
    const mod = e.slice(0, 16).reduce((a, b) => a + b, 0) % 3;
    k = mod === 0 ? sha256(e) : mod === 1 ? sha384(e) : sha512(e);
    if (round >= 63 && e[e.length - 1] <= round - 31) break;
  }
  return k.slice(0, 32);
}

interface Security {
  key: Uint8Array;
  streamMethod: Method;
  stringMethod: Method;
  encryptMetadata: boolean;
}

function readSecurity(enc: PDFDict, fileId: Uint8Array, password: string): Security {
  const num = (d: PDFDict, k: string, def: number) => {
    const v = d.lookup(N(k));
    return v instanceof PDFNumber ? v.asNumber() : def;
  };
  const str = (k: string) => {
    const v = enc.lookup(N(k));
    if (v instanceof PDFString || v instanceof PDFHexString) return v.asBytes();
    throw new Error('El cifrado de este PDF está dañado.');
  };
  const filter = enc.lookup(N('Filter'));
  if (filter !== N('Standard')) {
    throw new Error('Este PDF usa un certificado o un sistema de protección propio que no se puede abrir aquí.');
  }

  const V = num(enc, 'V', 0);
  const R = num(enc, 'R', 2);
  const em = enc.lookup(N('EncryptMetadata'));
  const encryptMetadata = !(em instanceof PDFBool && !em.asBoolean());

  let bits = V === 1 ? 40 : num(enc, 'Length', 40);
  let streamMethod: Method = 'rc4';
  let stringMethod: Method = 'rc4';
  if (V >= 4) {
    bits = V === 4 ? 128 : 256;
    const cf = enc.lookupMaybe(N('CF'), PDFDict);
    const methodOf = (key: string): Method => {
      const name = enc.lookup(N(key));
      if (!(name instanceof PDFName) || name === N('Identity')) return 'none';
      const cfm = cf?.lookupMaybe(name, PDFDict)?.lookup(N('CFM'));
      if (cfm === N('V2')) return 'rc4';
      if (cfm === N('AESV2')) return 'aes128';
      if (cfm === N('AESV3')) return 'aes256';
      return 'none';
    };
    streamMethod = methodOf('StmF');
    stringMethod = methodOf('StrF');
  }

  if (R >= 5) {
    const pwd = new TextEncoder().encode(password.normalize('NFKC')).slice(0, 127);
    const O = str('O').slice(0, 48);
    const U = str('U').slice(0, 48);
    const hash = (salt: Uint8Array, udata: Uint8Array) =>
      R === 5 ? sha256(concat(pwd, salt, udata)) : hashR6(pwd, salt, udata);
    const none = new Uint8Array(0);
    const unwrap = (kek: Uint8Array, wrapped: Uint8Array) =>
      cbc(kek, new Uint8Array(16), { disablePadding: true }).decrypt(wrapped.slice(0, 32));
    let key: Uint8Array;
    if (same(hash(U.slice(32, 40), none), U.slice(0, 32))) {
      key = unwrap(hash(U.slice(40, 48), none), str('UE'));
    } else if (same(hash(O.slice(32, 40), U), O.slice(0, 32))) {
      key = unwrap(hash(O.slice(40, 48), U), str('OE'));
    } else {
      throw new WrongPasswordError();
    }
    return { key, streamMethod, stringMethod, encryptMetadata };
  }

  const O = str('O').slice(0, 32);
  const U = str('U');
  const P = num(enc, 'P', 0) | 0;
  const n = bits / 8;
  const computeKey = (padded: Uint8Array) => {
    let h = md5(
      concat(
        padded,
        O,
        Uint8Array.from([P & 255, (P >> 8) & 255, (P >> 16) & 255, (P >>> 24) & 255]),
        fileId,
        R >= 4 && !encryptMetadata ? Uint8Array.from([255, 255, 255, 255]) : new Uint8Array(0)
      )
    );
    if (R >= 3) for (let i = 0; i < 50; i++) h = md5(h.slice(0, n));
    return h.slice(0, n);
  };
  const isUser = (key: Uint8Array) => {
    if (R === 2) return same(rc4(key, PAD), U.slice(0, 32));
    let x = rc4(key, md5(concat(PAD, fileId)));
    for (let i = 1; i <= 19; i++) x = rc4(xorKey(key, i), x);
    return same(x, U.slice(0, 16));
  };

  const padded = passwordBytesLegacy(password);
  let key = computeKey(padded);
  if (!isUser(key)) {
    let h = md5(padded);
    if (R >= 3) for (let i = 0; i < 50; i++) h = md5(h);
    const ownerKey = h.slice(0, n);
    let user: Uint8Array = O;
    if (R === 2) user = rc4(ownerKey, O);
    else for (let i = 19; i >= 0; i--) user = rc4(xorKey(ownerKey, i), user);
    key = computeKey(user);
    if (!isUser(key)) throw new WrongPasswordError();
  }
  return { key, streamMethod, stringMethod, encryptMetadata };
}

function decryptData(sec: Security, method: Method, ref: PDFRef, data: Uint8Array): Uint8Array {
  if (method === 'none') return data;
  if (method === 'aes256') return aesCbcDecrypt(sec.key, data);
  const num = ref.objectNumber;
  const gen = ref.generationNumber;
  const salt = [num & 255, (num >> 8) & 255, (num >> 16) & 255, gen & 255, (gen >> 8) & 255];
  if (method === 'aes128') salt.push(0x73, 0x41, 0x6c, 0x54);
  const objKey = md5(concat(sec.key, Uint8Array.from(salt))).slice(0, Math.min(16, sec.key.length + 5));
  return method === 'aes128' ? aesCbcDecrypt(objKey, data) : rc4(objKey, data);
}

const toHex = (b: Uint8Array) => Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');

function decryptStrings(obj: PDFObject, sec: Security, ref: PDFRef): PDFObject {
  if (obj instanceof PDFString || obj instanceof PDFHexString) {
    return PDFHexString.of(toHex(decryptData(sec, sec.stringMethod, ref, obj.asBytes())));
  }
  if (obj instanceof PDFArray) {
    for (let i = 0; i < obj.size(); i++) obj.set(i, decryptStrings(obj.get(i), sec, ref));
  } else if (obj instanceof PDFDict) {
    const isSig = obj.has(N('ByteRange'));
    for (const [k, v] of obj.entries()) {
      if (isSig && k === N('Contents')) continue;
      obj.set(k, decryptStrings(v, sec, ref));
    }
  } else if (obj instanceof PDFRawStream) {
    decryptStrings(obj.dict, sec, ref);
  }
  return obj;
}

type ParserInternals = {
  context: PDFContext;
  parseIndirectObject: () => Promise<PDFRef>;
  parseIndirectObjectHeader: () => PDFRef;
  skipWhitespaceAndComments: () => void;
  parseObject: () => PDFObject;
  matchKeyword: (k: number[]) => boolean;
};

const ENDOBJ = [...'endobj'].map((c) => c.charCodeAt(0));

export async function decryptPdfBytes(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  const parser = PDFParser.forBytesWithOptions(bytes, Infinity);
  const inner = parser as unknown as ParserInternals;
  const sequence: [PDFRef, PDFObject][] = [];

  inner.parseIndirectObject = async function () {
    const ref = inner.parseIndirectObjectHeader();
    inner.skipWhitespaceAndComments();
    const object = inner.parseObject();
    inner.skipWhitespaceAndComments();
    inner.matchKeyword(ENDOBJ);
    if (object instanceof PDFRawStream && object.dict.get(N('Type')) === N('XRef')) {
      const t = inner.context.trailerInfo;
      for (const k of ['Root', 'Encrypt', 'Info', 'ID'] as const) t[k] = object.dict.get(N(k)) ?? t[k];
    } else {
      sequence.push([ref, object]);
      inner.context.assign(ref, object);
    }
    return ref;
  };

  const context = await parser.parseDocument();
  const encRef = context.trailerInfo.Encrypt;
  const enc = context.lookup(encRef);
  if (!(enc instanceof PDFDict)) return bytes; // no estaba cifrado

  const idArr = context.lookup(context.trailerInfo.ID);
  const id0 = idArr instanceof PDFArray ? idArr.lookup(0) : undefined;
  const fileId = id0 instanceof PDFString || id0 instanceof PDFHexString ? id0.asBytes() : new Uint8Array(0);
  const sec = readSecurity(enc, fileId, password);

  // Se reproduce la lectura en el orden del archivo para respetar las actualizaciones incrementales.
  for (const [ref, object] of sequence) {
    if (ref === encRef) continue;
    if (!(object instanceof PDFRawStream)) {
      context.assign(ref, decryptStrings(object, sec, ref));
      continue;
    }
    const type = object.dict.get(N('Type'));
    const plainMetadata = type === N('Metadata') && !sec.encryptMetadata;
    const ownFilter = [object.dict.lookup(N('Filter'))].flatMap((f) =>
      f instanceof PDFArray ? f.asArray() : [f]
    );
    const identity = ownFilter.includes(N('Crypt')) || plainMetadata;
    decryptStrings(object, sec, ref);
    const data = identity ? object.contents : decryptData(sec, sec.streamMethod, ref, object.contents);
    const plain = PDFRawStream.of(object.dict, data);
    if (type === N('ObjStm')) {
      context.delete(ref);
      await PDFObjectStreamParser.forStream(plain).parseIntoContext();
    } else {
      context.assign(ref, plain);
    }
  }

  if (encRef instanceof PDFRef) context.delete(encRef);
  delete context.trailerInfo.Encrypt;

  const PdfDocumentCtor = PDFDocument as unknown as new (
    ctx: PDFContext,
    ignoreEncryption: boolean,
    updateMetadata: boolean
  ) => PDFDocument;
  const doc = new PdfDocumentCtor(context, true, false);
  return doc.save({ updateFieldAppearances: false });
}
