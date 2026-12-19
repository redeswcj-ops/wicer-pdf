import { CryptoSealInfo, NativeTextBlock, PdfOverlayObject } from '../types/pdf';

export interface PiiDetectionResult {
  id: string;
  pageIndex: number;
  category: 'NIF/DNI' | 'IBAN' | 'TARJETA' | 'EMAIL' | 'TELEFONO' | 'IMPORTE';
  matchedValue: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const PII_PATTERNS: Array<{
  category: PiiDetectionResult['category'];
  regex: RegExp;
}> = [
  {
    category: 'IBAN',
    regex: /\b[A-Z]{2}\d{2}(?:[\s-]?\d{4}){4,6}\b/g,
  },
  {
    category: 'TARJETA',
    regex: /\b(?:\d{4}[\s-]){3}\d{4}\b/g,
  },
  {
    category: 'NIF/DNI',
    regex: /\b(?:[0-9XYZ]\d{7}[-\s]?[A-Z]|[A-HJNP-SUVW]\d{7}[0-9A-J])\b/gi,
  },
  {
    category: 'EMAIL',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    category: 'TELEFONO',
    regex: /(?:\+\d{1,3}[\s-]?)?(?:\d{3}[\s-]?){2}\d{3}\b/g,
  },
  {
    category: 'IMPORTE',
    regex: /\b\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?\s?(?:EUR|USD|€|\$)\b/g,
  },
];

export function scanDocumentForPii(
  blocks: NativeTextBlock[],
  enabledCategories?: PiiDetectionResult['category'][]
): PiiDetectionResult[] {
  const results: PiiDetectionResult[] = [];
  const activeSet = enabledCategories ? new Set(enabledCategories) : null;

  for (const blk of blocks) {
    if (blk.isDeleted || !blk.currentText.trim()) continue;
    const text = blk.currentText;
    const totalLen = Math.max(1, text.length);

    for (const { category, regex } of PII_PATTERNS) {
      if (activeSet && !activeSet.has(category)) continue;
      regex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(text)) !== null) {
        const val = match[0];
        // Avoid matching IBAN inner 16 digits twice as TARJETA
        if (
          category === 'TARJETA' &&
          results.some(
            (r) =>
              r.pageIndex === blk.pageIndex &&
              Math.abs(r.y - blk.y) < 0.005 &&
              r.matchedValue.includes(val.trim())
          )
        ) {
          continue;
        }

        const startRatio = match.index / totalLen;
        const lenRatio = val.length / totalLen;

        const subX = Math.max(0, blk.x + blk.width * startRatio - 0.003);
        const subW = Math.min(1 - subX, Math.max(0.035, blk.width * lenRatio + 0.008));

        results.push({
          id: `pii-${blk.id}-${category}-${match.index}`,
          pageIndex: blk.pageIndex,
          category,
          matchedValue: val,
          x: subX,
          y: Math.max(0, blk.y - 0.002),
          width: subW,
          height: Math.max(0.018, blk.height + 0.004),
        });
      }
    }
  }

  return results;
}

export function piiDetectionsToRedactionObjects(
  detections: PiiDetectionResult[],
  applyImmediately = false
): PdfOverlayObject[] {
  return detections.map((d) => ({
    id: `redact-${d.id}-${Date.now()}`,
    pageIndex: d.pageIndex,
    kind: 'redaction',
    x: d.x,
    y: d.y,
    width: d.width,
    height: d.height,
    color: '#dc2626',
    fillColor: '#000000',
    opacity: 1,
    piiType: d.category,
    overlayLabel: `[${d.category}]`,
    redactionApplied: applyImmediately,
    layerName: 'Censura RGPD',
    visible: true,
  }));
}

function bufferToHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes);
  const hashBuf = await window.crypto.subtle.digest('SHA-256', copy.buffer);
  return bufferToHex(hashBuf);
}

export async function generateCryptographicSeal(
  pdfBytes: Uint8Array,
  signerName: string,
  signerRole: string
): Promise<CryptoSealInfo> {
  const sha256Hash = await computeSha256Hex(pdfBytes);
  const sealedAt = new Date().toISOString();

  const keyPair = await window.crypto.subtle.generateKey(
    {
      name: 'ECDSA',
      namedCurve: 'P-256',
    },
    true,
    ['sign', 'verify']
  );

  const payload = new TextEncoder().encode(`${sha256Hash}|${signerName}|${signerRole}|${sealedAt}`);
  const sigBuf = await window.crypto.subtle.sign(
    {
      name: 'ECDSA',
      hash: { name: 'SHA-256' },
    },
    keyPair.privateKey,
    payload
  );

  const spki = await window.crypto.subtle.exportKey('spki', keyPair.publicKey);
  const pubKeyHash = await window.crypto.subtle.digest('SHA-256', spki);
  const publicKeyFingerprint = bufferToHex(pubKeyHash).slice(0, 16).toUpperCase();

  return {
    sealedAt,
    signerName,
    signerRole,
    sha256Hash,
    publicKeyFingerprint,
    signatureHex: bufferToHex(sigBuf),
    verified: true,
  };
}

export async function removeWhiteBackgroundFromSignature(imageDataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(imageDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imgData.data;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        // Transparentize near-white paper backgrounds smoothly
        const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
        if (luminance > 228) {
          data[i + 3] = 0;
        } else if (luminance > 195) {
          data[i + 3] = Math.round(((228 - luminance) / 33) * data[i + 3]);
        }
      }
      ctx.putImageData(imgData, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(imageDataUrl);
    img.src = imageDataUrl;
  });
}
