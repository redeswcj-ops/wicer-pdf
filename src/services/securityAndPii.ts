import { NativeTextBlock, PdfOverlayObject } from '../types/pdf';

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
    regex: /(?:(?:€|\$|\b(?:EUR|USD))\s?(?:\d{1,3}(?:[.,\s]\d{3})+|\d+)(?:[.,]\d{1,2})?(?!\d)|(?<![\d.,])(?:\d{1,3}(?:[.,\s]\d{3})+|\d+)(?:[.,]\d{1,2})?\s?(?:€|\$|(?:EUR|USD|euros?)\b))/gi,
  },
];

let measurer: CanvasRenderingContext2D | null | undefined;

/** Ancho relativo de un texto con la letra del bloque; sin lienzo, por número de caracteres. */
function textWidth(blk: NativeTextBlock, text: string): number {
  if (measurer === undefined) {
    measurer = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  if (!measurer) return text.length;
  const family = { sans: 'Helvetica, Arial, sans-serif', serif: '"Times New Roman", serif', mono: '"Courier New", monospace' };
  measurer.font = `${blk.italic ? 'italic ' : ''}${blk.bold ? 'bold ' : ''}100px ${family[blk.fontFamily]}`;
  return measurer.measureText(text).width;
}

/** Zona que ocupa un trozo del texto, con margen de una letra: tapar de más es mejor que dejar algo a la vista. */
function matchBox(blk: NativeTextBlock, index: number, length: number): { x: number; width: number } {
  const text = blk.currentText;
  // En un texto girado las letras no avanzan de izquierda a derecha: se tapa entero.
  if (blk.rotation) return { x: blk.x, width: blk.width };
  const total = textWidth(blk, text) || 1;
  const margin = blk.width / Math.max(1, text.length);
  const from = blk.x + (blk.width * textWidth(blk, text.slice(0, index))) / total;
  const to = blk.x + (blk.width * textWidth(blk, text.slice(0, index + length))) / total;
  const x = Math.max(0, from - (index > 0 ? margin : 0.003));
  return { x, width: Math.min(1 - x, Math.max(0.035, to + margin - x)) };
}

export function scanDocumentForPii(
  blocks: NativeTextBlock[],
  enabledCategories?: PiiDetectionResult['category'][]
): PiiDetectionResult[] {
  const results: PiiDetectionResult[] = [];
  const activeSet = enabledCategories ? new Set(enabledCategories) : null;

  for (const blk of blocks) {
    if (blk.isDeleted || !blk.currentText.trim()) continue;
    const text = blk.currentText;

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

        const { x: subX, width: subW } = matchBox(blk, match.index, val.length);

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

/** La huella que haya en el texto pegado (sola o como la guarda «Guardar en .txt»), o null. */
export function parseSha256(text: string): string | null {
  return /^\s*([0-9a-f]{64})(\s|$)/i.exec(text)?.[1].toLowerCase() ?? null;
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
