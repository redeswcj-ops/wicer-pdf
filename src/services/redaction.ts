import { DocumentTab, ExtractedTable, NativeTextBlock, PdfOverlayObject } from '../types/pdf';

/** Una censura aplicada lo está aunque su capa se haya ocultado en el editor. */
export function appliedRedactions(tab: DocumentTab): PdfOverlayObject[] {
  return tab.objects.filter((o) => o.kind === 'redaction' && o.redactionApplied);
}

function isCovered(b: NativeTextBlock, r: PdfOverlayObject): boolean {
  if (b.pageIndex !== r.pageIndex) return false;
  // Un texto editado puede ocupar más que su caja original.
  const grow = Math.max(1, b.currentText.length / Math.max(1, b.originalText.length || b.currentText.length));
  const turn = b.rotation ?? 0;
  const vertical = turn % 180 !== 0;
  let { x, y, width, height } = b;
  if (vertical) {
    if (turn === 270) y -= height * (grow - 1);
    height *= grow;
  } else {
    if (turn === 180) x -= width * (grow - 1);
    width *= grow;
  }
  const ox = Math.min(x + width, r.x + r.width) - Math.max(x, r.x);
  const oy = Math.min(y + height, r.y + r.height) - Math.max(y, r.y);
  if (ox <= 0 || oy <= 0) return false;
  // Rozar la línea de al lado no cuenta; tapar parte de un solo carácter, sí.
  const across = vertical ? ox / width : oy / height;
  const along = vertical ? oy / height : ox / width;
  return across > 0.2 && along > 0.2 / Math.max(1, b.currentText.length);
}

export const REDACTED = '█████';
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Indica si un texto (título, marcador…) repite algo censurado. */
export function redactedTextMatcher(tab: DocumentTab): (value: string) => boolean {
  const redactions = appliedRedactions(tab);
  const secrets = tab.nativeTextBlocks
    .filter((b) => redactions.some((r) => isCovered(b, r)))
    .flatMap((b) => [squash(b.originalText), squash(b.currentText)])
    .filter(Boolean);
  return (value) => secrets.some((s) => squash(value).includes(s));
}

/**
 * Copia de la pestaña sin el contenido censurado, para los formatos que no salen del PDF
 * compilado. Se tacha el bloque entero: no se conoce la posición exacta de cada letra.
 */
export function redactTabContent(tab: DocumentTab): DocumentTab {
  const redactions = appliedRedactions(tab);
  if (redactions.length === 0) return tab;

  const secrets = new Map<number, Set<string>>();
  const nativeTextBlocks = tab.nativeTextBlocks.map((b) => {
    if (!redactions.some((r) => isCovered(b, r))) return b;
    for (const text of [squash(b.originalText), squash(b.currentText)]) {
      if (!text) continue;
      secrets.set(b.pageIndex, (secrets.get(b.pageIndex) ?? new Set()).add(text));
    }
    return { ...b, originalText: REDACTED, currentText: REDACTED };
  });

  // Las tablas no guardan la posición de cada celda: se comparan por texto.
  const cleanTable = (t: ExtractedTable): ExtractedTable => {
    const texts = [...(secrets.get(t.pageIndex) ?? [])];
    if (texts.length === 0) return t;
    const tokens = new Set(texts.flatMap((s) => s.split(' ')).filter((w) => w.length >= 3));
    const clean = (cell: string) => {
      const value = squash(cell);
      const hit =
        value !== '' &&
        (texts.some((s) => ` ${value} `.includes(` ${s} `)) || value.split(' ').some((w) => tokens.has(w)));
      return hit ? REDACTED : cell;
    };
    return { ...t, title: clean(t.title), headers: t.headers.map(clean), rows: t.rows.map((r) => r.map(clean)) };
  };
  const isSecret = redactedTextMatcher(tab);
  const cleanText = (value: string) => (isSecret(value) ? REDACTED : value);

  return {
    ...tab,
    nativeTextBlocks,
    extractedTables: tab.extractedTables.map(cleanTable),
    bookmarks: tab.bookmarks.map((b) => ({ ...b, title: cleanText(b.title) })),
    metadata: { ...tab.metadata, title: cleanText(tab.metadata.title) },
  };
}
