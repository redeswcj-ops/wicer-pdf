import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { DocumentTab, NativeTextBlock } from '../types/pdf';
import { alignPages } from './alignPages';
import { type PageLine, isRenumbered, withoutPageNumber } from './pageNumbers';
import { compileFinalPdf, extractAllNativeTextBlocks, loadPdfProxy } from './pdfEngine';
import { appliedRedactions, redactTabContent } from './redaction';

export interface PageDiffReport {
  /** Número de la página en cada documento; falta si solo existe en el otro. */
  pageA?: number;
  pageB?: number;
  /** Hay algo distinto, aunque sea demasiado pequeño para notarse en el porcentaje. */
  changed: boolean;
  changedPixelRatioPct: number;
  imgDataUrlA: string;
  imgDataUrlB: string;
  diffImageUrl: string;
  addedLines: string[];
  removedLines: string[];
  /** Ha cambiado su número de página, y eso no se cuenta como cambio. */
  renumbered: boolean;
}

export interface ComparableVersion {
  bytes: Uint8Array;
  /** Texto de las páginas donde no se puede leer bien del propio PDF. */
  linesByPage?: Map<number, PageLine[]>;
}

const PAGE_WIDTH = 595;
/** Tope para tiques y planos muy alargados: un lienzo mayor puede fallar en el móvil. */
const MAX_PAGE_HEIGHT = 4000;
export const ADDED_COLOR = '#10b981';
export const REMOVED_COLOR = '#ef4444';
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

const toLines = (text: string): PageLine[] =>
  text
    .split('\n')
    .map((t) => ({ text: t.replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.text);

const blockLines = (block: NativeTextBlock): PageLine[] => {
  const lines = toLines(block.currentText);
  const { x, y, width, height } = block;
  return lines.length === 1 ? [{ ...lines[0], box: { x, y, width, height } }] : lines;
};

/** El documento tal como se ve ahora, con las ediciones que aún no se han exportado. */
export async function currentVersion(tab: DocumentTab): Promise<ComparableVersion> {
  const { bytes, unresolvedPages } = await compileFinalPdf(tab);
  // En estas páginas el PDF no tiene texto (censura) o conserva el antiguo debajo del nuevo.
  const pages = new Set([...appliedRedactions(tab).map((r) => r.pageIndex), ...unresolvedPages]);
  if (pages.size === 0) return { bytes };
  const safe = redactTabContent(tab);
  const linesByPage = new Map<number, PageLine[]>();
  for (const p of pages) {
    linesByPage.set(p, [
      ...safe.nativeTextBlocks.filter((b) => b.pageIndex === p && !b.isDeleted).flatMap(blockLines),
      ...safe.objects
        .filter((o) => o.pageIndex === p && o.kind === 'text' && o.visible !== false)
        .flatMap((o) => toLines(o.text ?? '')),
    ]);
  }
  return { bytes, linesByPage };
}

/** Líneas de `lines` que no están en `other`, contando las repetidas. */
export function linesMissingIn(lines: string[], other: string[]): string[] {
  const left = new Map<string, number>();
  for (const l of other) left.set(l, (left.get(l) ?? 0) + 1);
  return lines.filter((l) => {
    const n = left.get(l) ?? 0;
    if (n > 0) left.set(l, n - 1);
    return n === 0;
  });
}

async function pageHeight(proxy: PDFDocumentProxy, p: number | undefined): Promise<number> {
  if (p === undefined) return 0;
  const vp = (await proxy.getPage(p + 1)).getViewport({ scale: 1 });
  return (vp.height / vp.width) * PAGE_WIDTH;
}

async function drawPage(proxy: PDFDocumentProxy, p: number | undefined, width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  if (p !== undefined) {
    const page = await proxy.getPage(p + 1);
    const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
    await page.render({ canvasContext: ctx, viewport }).promise;
    page.cleanup();
  }
  return { url: canvas.toDataURL('image/png'), pixels: ctx.getImageData(0, 0, width, height).data };
}

const THUMB = 48;

interface PageContent {
  lines: PageLine[];
  /** El texto sin el número de página, que cambia aunque la página sea la misma. */
  key: string;
  words: Map<string, number>;
  wordCount: number;
  /** Miniatura con la tinta de cada punto. Solo si hace falta: páginas escaneadas o sin texto. */
  ink?: Uint8Array;
}

async function readPages(version: ComparableVersion, proxy: PDFDocumentProxy): Promise<PageContent[]> {
  const pages: PageContent[] = [];
  for (let p = 0; p < proxy.numPages; p++) {
    const lines =
      version.linesByPage?.get(p) ?? (await extractAllNativeTextBlocks(proxy, p, p + 1)).flatMap(blockLines);
    const texts = lines.map(withoutPageNumber).filter(Boolean);
    const list = texts.join(' ').toLowerCase().split(' ').filter(Boolean);
    const words = new Map<string, number>();
    for (const w of list) words.set(w, (words.get(w) ?? 0) + 1);
    pages.push({ lines, key: texts.join('\n'), words, wordCount: list.length });
  }
  return pages;
}

async function addInk(proxy: PDFDocumentProxy, pages: PageContent[]) {
  for (let p = 0; p < pages.length; p++) {
    const { pixels } = await drawPage(proxy, p, THUMB, Math.round(THUMB * 1.42));
    pages[p].ink = Uint8Array.from({ length: pixels.length / 4 }, (_, i) =>
      Math.round(255 - (pixels[i * 4] + pixels[i * 4 + 1] + pixels[i * 4 + 2]) / 3)
    );
  }
}

/** Parecido entre dos páginas, de 0 a 1: por sus palabras o, si a alguna le faltan, por su imagen. */
function pageSimilarity(a: PageContent, b: PageContent): number {
  if (a.wordCount > 0 && b.wordCount > 0) {
    if (a.key === b.key) return 1;
    let shared = 0;
    for (const [w, n] of a.words) shared += Math.min(n, b.words.get(w) ?? 0);
    // Nunca 1: con las mismas palabras en otro orden no es la misma página.
    return Math.min(0.99, (2 * shared) / (a.wordCount + b.wordCount));
  }
  if (!a.ink || !b.ink) return 0;
  let common = 0;
  let all = 0;
  for (let i = 0; i < a.ink.length; i++) {
    common += Math.min(a.ink[i], b.ink[i]);
    all += Math.max(a.ink[i], b.ink[i]);
  }
  return all === 0 ? 1 : common / all;
}

/** Empareja las páginas por su contenido y compara cada pareja, por imagen y por texto. */
export async function comparePdfs(
  first: ComparableVersion,
  second: ComparableVersion,
  onProgress?: (page: number, total: number) => void
): Promise<PageDiffReport[]> {
  const added = rgb(ADDED_COLOR);
  const removed = rgb(REMOVED_COLOR);
  const proxyA = await loadPdfProxy(first.bytes);
  let proxyB: PDFDocumentProxy | null = null;
  try {
    proxyB = await loadPdfProxy(second.bytes);
    const pagesA = await readPages(first, proxyA);
    const pagesB = await readPages(second, proxyB);
    if ([...pagesA, ...pagesB].some((page) => page.wordCount === 0)) {
      await addInk(proxyA, pagesA);
      await addInk(proxyB, pagesB);
    }
    const pairs = alignPages(pagesA.length, pagesB.length, (i, j) => pageSimilarity(pagesA[i], pagesB[j]));
    const reports: PageDiffReport[] = [];

    for (const [index, pair] of pairs.entries()) {
      onProgress?.(index + 1, pairs.length);
      // La hoja común es tan alta como la más alta de las dos, para no recortar ninguna.
      const heightA = await pageHeight(proxyA, pair.a);
      const heightB = await pageHeight(proxyB, pair.b);
      const fullHeight = Math.max(heightA, heightB);
      const fit = Math.min(1, MAX_PAGE_HEIGHT / fullHeight);
      const width = Math.max(1, Math.round(PAGE_WIDTH * fit));
      const height = Math.max(1, Math.round(fullHeight * fit));

      const a = await drawPage(proxyA, pair.a, width, height);
      const b = await drawPage(proxyB, pair.b, width, height);

      let linesA = pair.a === undefined ? [] : pagesA[pair.a].lines;
      let linesB = pair.b === undefined ? [] : pagesB[pair.b].lines;
      // El número de página que solo se ha corrido no es un cambio: ni su texto ni su dibujo.
      const ignored = new Uint8Array(width * height);
      let renumbered = false;
      if (pair.a !== undefined && pair.b !== undefined) {
        const shift = { page: pair.b - pair.a, total: pagesB.length - pagesA.length };
        for (const la of linesA) {
          const lb = linesB.find((l) => isRenumbered(la, l, shift));
          if (!lb) continue;
          renumbered = true;
          linesA = linesA.filter((l) => l !== la);
          linesB = linesB.filter((l) => l !== lb);
          for (const [box, own] of [
            [la.box!, heightA * fit],
            [lb.box!, heightB * fit],
          ] as const) {
            const x0 = Math.max(0, Math.floor(box.x * width) - 2);
            const x1 = Math.min(width, Math.ceil((box.x + box.width) * width) + 2);
            const y1 = Math.min(height, Math.ceil((box.y + box.height) * own) + 2);
            for (let y = Math.max(0, Math.floor(box.y * own) - 2); y < y1; y++) ignored.fill(1, y * width + x0, y * width + x1);
          }
        }
      }
      const textsA = linesA.map((l) => l.text);
      const textsB = linesB.map((l) => l.text);
      const addedLines = linesMissingIn(textsB, textsA);
      const removedLines = linesMissingIn(textsA, textsB);

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      const out = ctx.createImageData(width, height);
      let changedPixels = 0;
      for (let i = 0; i < a.pixels.length; i += 4) {
        const [ar, ag, ab] = [a.pixels[i], a.pixels[i + 1], a.pixels[i + 2]];
        const [br, bg, bb] = [b.pixels[i], b.pixels[i + 1], b.pixels[i + 2]];
        out.data[i + 3] = 255;
        if (!ignored[i / 4] && Math.abs(ar - br) + Math.abs(ag - bg) + Math.abs(ab - bb) > 45) {
          changedPixels++;
          // Más oscuro en el segundo: hay tinta nueva. Más claro: se ha quitado.
          const color = br + bg + bb < ar + ag + ab ? added : removed;
          for (let c = 0; c < 3; c++) out.data[i + c] = color[c];
        } else {
          // Lo que no cambia queda atenuado.
          for (let c = 0; c < 3; c++) out.data[i + c] = Math.round(255 - (255 - b.pixels[i + c]) * 0.35);
        }
      }
      ctx.putImageData(out, 0, 0);

      const unpaired = pair.a === undefined || pair.b === undefined;

      reports.push({
        ...(pair.a === undefined ? {} : { pageA: pair.a + 1 }),
        ...(pair.b === undefined ? {} : { pageB: pair.b + 1 }),
        changed: unpaired || changedPixels > 0 || addedLines.length > 0 || removedLines.length > 0,
        changedPixelRatioPct: (changedPixels / (width * height)) * 100,
        imgDataUrlA: a.url,
        imgDataUrlB: b.url,
        diffImageUrl: canvas.toDataURL('image/png'),
        addedLines,
        removedLines,
        renumbered,
      });
    }
    return reports;
  } finally {
    void proxyA.destroy();
    void proxyB?.destroy();
  }
}
