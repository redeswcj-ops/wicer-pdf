import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { DocumentTab } from '../types/pdf';
import { compileFinalPdf, extractAllNativeTextBlocks, loadPdfProxy } from './pdfEngine';
import { appliedRedactions, redactTabContent } from './redaction';

export interface PageDiffReport {
  pageNumber: number;
  /** Hay algo distinto, aunque sea demasiado pequeño para notarse en el porcentaje. */
  changed: boolean;
  changedPixelRatioPct: number;
  /** La página solo existe en uno de los dos documentos. */
  onlyIn?: 'first' | 'second';
  imgDataUrlA: string;
  imgDataUrlB: string;
  diffImageUrl: string;
  addedLines: string[];
  removedLines: string[];
}

export interface ComparableVersion {
  bytes: Uint8Array;
  /** Texto de las páginas donde no se puede leer bien del propio PDF. */
  linesByPage?: Map<number, string[]>;
}

const PAGE_WIDTH = 595;
/** Tope para tiques y planos muy alargados: un lienzo mayor puede fallar en el móvil. */
const MAX_PAGE_HEIGHT = 4000;
export const ADDED_COLOR = '#10b981';
export const REMOVED_COLOR = '#ef4444';
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

const toLines = (texts: string[]) =>
  texts.flatMap((t) => t.split('\n')).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);

/** El documento tal como se ve ahora, con las ediciones que aún no se han exportado. */
export async function currentVersion(tab: DocumentTab): Promise<ComparableVersion> {
  const { bytes, unresolvedPages } = await compileFinalPdf(tab);
  // En estas páginas el PDF no tiene texto (censura) o conserva el antiguo debajo del nuevo.
  const pages = new Set([...appliedRedactions(tab).map((r) => r.pageIndex), ...unresolvedPages]);
  if (pages.size === 0) return { bytes };
  const safe = redactTabContent(tab);
  const linesByPage = new Map<number, string[]>();
  for (const p of pages) {
    linesByPage.set(
      p,
      toLines([
        ...safe.nativeTextBlocks.filter((b) => b.pageIndex === p && !b.isDeleted).map((b) => b.currentText),
        ...safe.objects
          .filter((o) => o.pageIndex === p && o.kind === 'text' && o.visible !== false)
          .map((o) => o.text ?? ''),
      ])
    );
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

async function pageHeight(proxy: PDFDocumentProxy, p: number): Promise<number> {
  if (p >= proxy.numPages) return 0;
  const vp = (await proxy.getPage(p + 1)).getViewport({ scale: 1 });
  return (vp.height / vp.width) * PAGE_WIDTH;
}

async function drawPage(proxy: PDFDocumentProxy, p: number, width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  if (p < proxy.numPages) {
    const page = await proxy.getPage(p + 1);
    const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
    await page.render({ canvasContext: ctx, viewport }).promise;
    page.cleanup();
  }
  return { url: canvas.toDataURL('image/png'), pixels: ctx.getImageData(0, 0, width, height).data };
}

async function pageLines(version: ComparableVersion, proxy: PDFDocumentProxy, p: number): Promise<string[]> {
  const known = version.linesByPage?.get(p);
  if (known) return known;
  return toLines((await extractAllNativeTextBlocks(proxy, p, p + 1)).map((b) => b.currentText));
}

/** Compara página a página, por imagen y por texto. */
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
    const total = Math.max(proxyA.numPages, proxyB.numPages);
    const reports: PageDiffReport[] = [];

    for (let p = 0; p < total; p++) {
      onProgress?.(p + 1, total);
      // La hoja común es tan alta como la más alta de las dos, para no recortar ninguna.
      const fullHeight = Math.max(await pageHeight(proxyA, p), await pageHeight(proxyB, p));
      const fit = Math.min(1, MAX_PAGE_HEIGHT / fullHeight);
      const width = Math.max(1, Math.round(PAGE_WIDTH * fit));
      const height = Math.max(1, Math.round(fullHeight * fit));

      const a = await drawPage(proxyA, p, width, height);
      const b = await drawPage(proxyB, p, width, height);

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
        if (Math.abs(ar - br) + Math.abs(ag - bg) + Math.abs(ab - bb) > 45) {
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

      const linesA = await pageLines(first, proxyA, p);
      const linesB = await pageLines(second, proxyB, p);
      const addedLines = linesMissingIn(linesB, linesA);
      const removedLines = linesMissingIn(linesA, linesB);
      const onlyIn = p >= proxyA.numPages ? 'second' : p >= proxyB.numPages ? 'first' : undefined;

      reports.push({
        pageNumber: p + 1,
        changed: Boolean(onlyIn) || changedPixels > 0 || addedLines.length > 0 || removedLines.length > 0,
        changedPixelRatioPct: (changedPixels / (width * height)) * 100,
        ...(onlyIn ? { onlyIn } : {}),
        imgDataUrlA: a.url,
        imgDataUrlB: b.url,
        diffImageUrl: canvas.toDataURL('image/png'),
        addedLines,
        removedLines,
      });
    }
    return reports;
  } finally {
    void proxyA.destroy();
    void proxyB?.destroy();
  }
}
