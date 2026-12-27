import * as pdfjsLib from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  PDFArray,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFFont,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFPage,
  PDFString,
  PDFTextField,
  StandardFonts,
  concatTransformationMatrix,
  degrees,
  popGraphicsState,
  pushGraphicsState,
  rgb,
} from 'pdf-lib';
import {
  BatesConfig,
  BookmarkItem,
  DocumentTab,
  ExtractedTable,
  HeaderFooterConfig,
  NativeTextBlock,
  PdfMetadataInfo,
  PdfOverlayObject,
  WatermarkConfig,
  QuarterTurn,
} from '../types/pdf';
import { sanitizeWinAnsi } from './winAnsi';
import { NormRect, rotateRect } from './pageOps';
import {
  Matrix,
  applyMatrix,
  multiply,
  pageGeometry,
  pinInheritedAttributes,
  saveCompact,
} from './pdfGeometry';
import { REDACTED, appliedRedactions, redactedTextMatcher } from './redaction';
import { removeTextInRegions, stripStructureText } from './textRemoval';
import { TextLook, readTextLooks } from './textStyle';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export function hexToRgbNormalized(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

export async function loadPdfProxy(pdfBytes: Uint8Array, password?: string): Promise<pdfjsLib.PDFDocumentProxy> {
  // Always slice so PDF.js worker transfer never detaches our stored Uint8Array!
  const copy = pdfBytes.slice();
  const loadingTask = pdfjsLib.getDocument({ data: copy, password });
  return await loadingTask.promise;
}

export interface CancellableRenderHandle {
  promise: Promise<{ width: number; height: number }>;
  cancel: () => void;
}

export function startPdfPageRender(
  pdfProxy: pdfjsLib.PDFDocumentProxy,
  pageIndex: number,
  targetCanvas: HTMLCanvasElement,
  scale: number
): CancellableRenderHandle {
  let cancelled = false;
  let activeRenderTask: pdfjsLib.RenderTask | null = null;

  const promise = (async () => {
    const page = await pdfProxy.getPage(pageIndex + 1);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssViewport = page.getViewport({ scale });
    const renderViewport = page.getViewport({ scale: scale * dpr });

    const cssW = Math.max(1, Math.floor(cssViewport.width));
    const cssH = Math.max(1, Math.floor(cssViewport.height));

    if (cancelled) return { width: cssW, height: cssH };

    // Render onto a dedicated offscreen canvas so concurrent zoom ticks never collide on targetCanvas
    const offscreen = document.createElement('canvas');
    offscreen.width = Math.max(1, Math.floor(renderViewport.width));
    offscreen.height = Math.max(1, Math.floor(renderViewport.height));
    const offCtx = offscreen.getContext('2d');
    if (!offCtx) return { width: cssW, height: cssH };

    offCtx.fillStyle = '#ffffff';
    offCtx.fillRect(0, 0, offscreen.width, offscreen.height);

    activeRenderTask = page.render({
      canvasContext: offCtx,
      viewport: renderViewport,
    });

    try {
      await activeRenderTask.promise;
    } catch (err: unknown) {
      const name = (err as { name?: string })?.name;
      if (name === 'RenderingCancelledException' || cancelled) {
        return { width: cssW, height: cssH };
      }
      throw err;
    }

    if (!cancelled) {
      targetCanvas.width = offscreen.width;
      targetCanvas.height = offscreen.height;
      const targetCtx = targetCanvas.getContext('2d');
      if (targetCtx) {
        targetCtx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
        targetCtx.drawImage(offscreen, 0, 0);
      }
    }

    return { width: cssW, height: cssH };
  })();

  return {
    promise,
    cancel: () => {
      cancelled = true;
      try {
        activeRenderTask?.cancel();
      } catch {
        // Ignore already-completed task cancellation
      }
    },
  };
}

export async function renderPdfPageToDataUrl(
  pdfProxy: pdfjsLib.PDFDocumentProxy,
  pageIndex: number,
  scale = 0.35,
  format: 'image/png' | 'image/jpeg' = 'image/png'
): Promise<string> {
  const page = await pdfProxy.getPage(pageIndex + 1);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas.toDataURL(format, 0.92);
}

/** Lee el texto de las páginas `from` (incluida) a `to` (excluida); sin límites, el documento entero. */
export async function extractAllNativeTextBlocks(
  pdfProxy: pdfjsLib.PDFDocumentProxy,
  from = 0,
  to = pdfProxy.numPages
): Promise<NativeTextBlock[]> {
  const allBlocks: NativeTextBlock[] = [];

  for (let p = from; p < Math.min(to, pdfProxy.numPages); p++) {
    const page = await pdfProxy.getPage(p + 1);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();

    interface RawChunk {
      str: string;
      x: number;
      yTop: number;
      w: number;
      h: number;
      fontSize: number;
      baseline: number;
      look: TextLook;
      /** Letras escritas con ese aspecto: en una línea mixta manda el más usado. */
      weight: number;
    }

    const written = content.items.filter(
      (item): item is TextItem => 'str' in item && item.str.trim().length > 0
    );
    // Las páginas escaneadas no tienen texto: leer sus instrucciones sería trabajo perdido.
    if (written.length === 0) continue;
    const lookOf = await readTextLooks(page, new Set(written.map((item) => item.fontName)));

    // Cada orientación se agrupa en su propio marco, donde el texto va de izquierda a derecha.
    const byTurn = new Map<QuarterTurn, RawChunk[]>();
    const { width: vw, height: vh } = viewport;
    for (const item of written) {
      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const quarter = Math.round(Math.atan2(tx[1], tx[0]) / (Math.PI / 2));
      const turn = ((((quarter % 4) + 4) % 4) * 90) as QuarterTurn;
      const [x, yBaseline] =
        turn === 90
          ? [tx[5], vw - tx[4]]
          : turn === 180
            ? [vw - tx[4], vh - tx[5]]
            : turn === 270
              ? [vh - tx[5], tx[4]]
              : [tx[4], tx[5]];
      const fontHeight = Math.max(6, Math.hypot(tx[2], tx[3]) || Math.abs(item.height) || 10);
      const chunk: RawChunk = {
        str: item.str,
        x,
        yTop: yBaseline - fontHeight * 0.85,
        w: Math.max(8, item.width * viewport.scale || item.str.length * fontHeight * 0.52),
        h: fontHeight * 1.15,
        fontSize: Math.round(fontHeight * 10) / 10,
        baseline: yBaseline,
        look: lookOf(item.fontName, item.transform[4], item.transform[5]),
        weight: item.str.trim().length,
      };
      byTurn.set(turn, [...(byTurn.get(turn) ?? []), chunk]);
    }

    let idx = 0;
    for (const [turn, rawChunks] of [...byTurn].sort((a, b) => a[0] - b[0])) {
      const [lw, lh] = turn % 180 === 0 ? [vw, vh] : [vh, vw];
      // Sort top-to-bottom, then left-to-right
      rawChunks.sort((a, b) => (Math.abs(a.yTop - b.yTop) > 3 ? a.yTop - b.yTop : a.x - b.x));

      // Merge adjacent words on same line UNLESS there is a wide column gap (> 22pt)
      const merged: RawChunk[] = [];
      for (const chunk of rawChunks) {
        const prev = merged[merged.length - 1];
        if (
          prev &&
          Math.abs(prev.yTop - chunk.yTop) <= 3.5 &&
          chunk.x - (prev.x + prev.w) < 20 &&
          chunk.x >= prev.x
        ) {
          const gap = chunk.x - (prev.x + prev.w);
          const needsSpace = gap > 1.5 && !prev.str.endsWith(' ') && !chunk.str.startsWith(' ');
          prev.str = `${prev.str}${needsSpace ? ' ' : ''}${chunk.str}`;
          prev.w = Math.max(prev.w, chunk.x + chunk.w - prev.x);
          prev.h = Math.max(prev.h, chunk.h);
          if (chunk.weight > prev.weight) {
            prev.look = chunk.look;
            prev.fontSize = chunk.fontSize;
            prev.baseline = chunk.baseline;
            prev.weight = chunk.weight;
          }
        } else {
          merged.push({ ...chunk });
        }
      }

      merged.forEach((m) => {
        const height = Math.min(0.25, Math.max(0.014, m.h / lh));
        allBlocks.push({
          id: `ntb-p${p}-${idx++}`,
          pageIndex: p,
          originalText: m.str,
          currentText: m.str,
          ...rotateRect(
            {
              x: Math.max(0, Math.min(0.98, m.x / lw)),
              y: Math.max(0, Math.min(0.98, m.yTop / lh)),
              width: Math.min(1 - m.x / lw, Math.max(0.03, m.w / lw)),
              height,
            },
            turn
          ),
          ...(turn ? { rotation: turn } : {}),
          fontSizePt: m.fontSize,
          ...m.look,
          baseline: Math.max(0.4, Math.min(1, (m.baseline - m.yTop) / (height * lh))),
          isModified: false,
          isDeleted: false,
        });
      });
    }
  }

  return allBlocks;
}

export async function extractPdfMetadata(pdfBytes: Uint8Array): Promise<PdfMetadataInfo> {
  try {
    const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    return {
      title: doc.getTitle() || '',
      author: doc.getAuthor() || '',
      subject: doc.getSubject() || '',
      keywords: doc.getKeywords() || '',
      creator: doc.getCreator() || '',
      producer: doc.getProducer() || '',
      creationDate: doc.getCreationDate()?.toISOString().slice(0, 10) || '',
      modificationDate: doc.getModificationDate()?.toISOString().slice(0, 10) || '',
    };
  } catch {
    return {
      title: '',
      author: '',
      subject: '',
      keywords: '',
      creator: '',
      producer: '',
      creationDate: '',
      modificationDate: '',
    };
  }
}

export function detectBookmarksFromBlocks(blocks: NativeTextBlock[]): BookmarkItem[] {
  const bookmarks: BookmarkItem[] = [];
  for (const b of blocks) {
    if (b.isDeleted) continue;
    const text = b.currentText.trim();
    if (text.length < 4 || text.length > 95) continue;
    const numberedSection = /^(\d+(\.\d+)*)\s+[A-ZÁÉÍÓÚÑ]/.test(text);
    if (b.fontSizePt >= 12 || numberedSection) {
      bookmarks.push({
        id: `bm-${b.id}`,
        title: text,
        pageIndex: b.pageIndex,
        level: b.fontSizePt >= 13.5 ? 0 : 1,
      });
    }
  }
  return bookmarks;
}

export function detectTablesFromBlocks(blocks: NativeTextBlock[], pageCount: number): ExtractedTable[] {
  const tables: ExtractedTable[] = [];

  for (let p = 0; p < pageCount; p++) {
    const pageBlocks = blocks
      .filter((b) => b.pageIndex === p && !b.isDeleted && b.currentText.trim().length > 0)
      .sort((a, b) => (Math.abs(a.y - b.y) > 0.008 ? a.y - b.y : a.x - b.x));

    // Group blocks into horizontal rows
    const rows: NativeTextBlock[][] = [];
    for (const blk of pageBlocks) {
      const lastRow = rows[rows.length - 1];
      if (lastRow && Math.abs(lastRow[0].y - blk.y) <= 0.01) {
        lastRow.push(blk);
      } else {
        rows.push([blk]);
      }
    }

    // Find contiguous runs of rows that have >= 3 columns
    let currentRun: NativeTextBlock[][] = [];
    let tableIdx = 1;

    const flushRun = () => {
      if (currentRun.length >= 3) {
        // Build unified column X anchors
        const colAnchors: number[] = [];
        for (const r of currentRun) {
          for (const cell of r) {
            if (!colAnchors.some((ax) => Math.abs(ax - cell.x) < 0.06)) {
              colAnchors.push(cell.x);
            }
          }
        }
        colAnchors.sort((a, b) => a - b);

        if (colAnchors.length >= 3) {
          const normalizedGrid = currentRun.map((r) => {
            const rowCells = new Array(colAnchors.length).fill('');
            for (const cell of r) {
              let bestCol = 0;
              let bestDist = Infinity;
              colAnchors.forEach((ax, idx) => {
                const d = Math.abs(ax - cell.x);
                if (d < bestDist) {
                  bestDist = d;
                  bestCol = idx;
                }
              });
              rowCells[bestCol] = rowCells[bestCol]
                ? `${rowCells[bestCol]} ${cell.currentText.trim()}`
                : cell.currentText.trim();
            }
            return rowCells;
          });

          tables.push({
            id: `tbl-p${p}-${tableIdx++}`,
            pageIndex: p,
            title: `Tabla Página ${p + 1} (#${tableIdx - 1})`,
            headers: normalizedGrid[0],
            rows: normalizedGrid.slice(1),
            blockIds: currentRun.flat().map((b) => b.id),
          });
        }
      }
      currentRun = [];
    };

    for (const r of rows) {
      if (r.length >= 3) {
        currentRun.push(r.sort((a, b) => a.x - b.x));
      } else {
        flushRun();
      }
    }
    flushRun();
  }

  return tables;
}

export function autoDetectFlatFormFields(blocks: NativeTextBlock[]): PdfOverlayObject[] {
  const detected: PdfOverlayObject[] = [];
  const labelPattern =
    /(nombre|apellidos|codigo|fecha|observaciones|cargo|departamento|email|correo|telefono|nif|dni|cif|direccion|firma)\s*[^:]*:/i;

  blocks.forEach((b, idx) => {
    if (b.isDeleted) return;
    const txt = b.currentText.trim();
    if (labelPattern.test(txt)) {
      const fieldX = Math.min(0.82, b.x + b.width + 0.015);
      const fieldW = Math.max(0.14, Math.min(0.38, 0.92 - fieldX));
      detected.push({
        id: `auto-field-${Date.now()}-${idx}`,
        pageIndex: b.pageIndex,
        kind: 'form-field',
        x: fieldX,
        y: Math.max(0.01, b.y - 0.004),
        width: fieldW,
        height: Math.max(0.026, b.height * 1.3),
        color: '#2563eb',
        fillColor: '#eff6ff',
        opacity: 0.95,
        fieldName: `campo_auto_${b.pageIndex + 1}_${idx + 1}`,
        fieldType: 'text',
        fieldValue: '',
        layerName: 'Formularios',
        visible: true,
      });
    }
  });

  return detected;
}

// =========================================================================
// PAGE ORGANIZATION & STRUCTURAL PDF MUTATIONS
// =========================================================================

export async function rotatePdfPages(
  pdfBytes: Uint8Array,
  pageIndices: number[],
  deltaDegrees: 90 | -90 | 180
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, { updateMetadata: false });
  for (const idx of pageIndices) {
    const page = doc.getPage(idx);
    page.setRotation(degrees((((page.getRotation().angle + deltaDegrees) % 360) + 360) % 360));
  }
  return saveCompact(doc);
}

export async function deletePdfPages(pdfBytes: Uint8Array, indicesToDelete: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, { updateMetadata: false });
  const sortedDesc = [...new Set(indicesToDelete)].sort((a, b) => b - a);
  if (sortedDesc.length >= doc.getPageCount()) {
    throw new Error('El documento debe conservar al menos una página.');
  }
  for (const idx of sortedDesc) {
    const { ref } = doc.getPage(idx);
    doc.removePage(idx);
    // Índices y enlaces pueden seguir apuntando a la página: se vacía para que no quede dentro del archivo.
    doc.context.assign(ref, PDFNull);
  }
  return saveCompact(doc);
}

export async function reorderPdfPages(pdfBytes: Uint8Array, newOrder: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, { updateMetadata: false });
  const pages = doc.getPages();
  if (newOrder.length !== pages.length || new Set(newOrder).size !== pages.length) {
    throw new Error('El nuevo orden de páginas no es válido.');
  }
  // Se mueven en el mismo documento para no perder formularios, índice ni metadatos.
  pages.forEach(pinInheritedAttributes);
  const ordered = newOrder.map((i) => pages[i]);
  for (let i = pages.length - 1; i >= 0; i--) doc.removePage(i);
  ordered.forEach((p) => doc.addPage(p));
  return saveCompact(doc);
}

export async function insertBlankPdfPage(pdfBytes: Uint8Array, insertAtIndex: number): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, { updateMetadata: false });
  const refPage = doc.getPage(Math.max(0, Math.min(doc.getPageCount() - 1, insertAtIndex - 1)));
  const { pw, ph } = pageGeometry(refPage);
  doc.insertPage(Math.max(0, Math.min(doc.getPageCount(), insertAtIndex)), [pw, ph]);
  return saveCompact(doc);
}

export async function mergePdfs(baseBytes: Uint8Array, extraBytes: Uint8Array, insertAt?: number): Promise<Uint8Array> {
  const baseDoc = await PDFDocument.load(baseBytes, { updateMetadata: false });
  const extraDoc = await PDFDocument.load(extraBytes, { updateMetadata: false });
  const copied = await baseDoc.copyPages(extraDoc, extraDoc.getPageIndices());
  const targetIdx = insertAt !== undefined ? Math.min(baseDoc.getPageCount(), Math.max(0, insertAt)) : baseDoc.getPageCount();
  copied.forEach((p, i) => baseDoc.insertPage(targetIdx + i, p));
  return saveCompact(baseDoc);
}

export async function extractPdfPages(pdfBytes: Uint8Array, pageIndices: number[]): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(pdfBytes, { updateMetadata: false });
  // Los enlaces entre páginas arrastrarían consigo páginas que no se han pedido.
  const wanted = new Set(pageIndices);
  srcDoc.getPages().forEach((p, i) => {
    if (!wanted.has(i)) for (const k of ['Contents', 'Resources', 'Annots']) p.node.delete(PDFName.of(k));
  });
  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(srcDoc, pageIndices);
  copied.forEach((p) => outDoc.addPage(p));
  return saveCompact(outDoc);
}

/** Recorta y devuelve también el rectángulo realmente aplicado (mínimo 50 pt, dentro de la página). */
export async function cropPdfPageNormalized(
  pdfBytes: Uint8Array,
  pageIndex: number,
  rect: NormRect
): Promise<{ bytes: Uint8Array; rect: NormRect }> {
  const doc = await PDFDocument.load(pdfBytes, { updateMetadata: false });
  const page = doc.getPage(pageIndex);
  const { pw, ph, toUser } = pageGeometry(page);
  const fit = (start: number, size: number, total: number) => {
    const s = Math.min(1, Math.max(size, 50 / total));
    return [Math.max(0, Math.min(start, 1 - s)), s];
  };
  const [x, width] = fit(rect.x, rect.width, pw);
  const [y, height] = fit(rect.y, rect.height, ph);
  const [ax, ay] = applyMatrix(toUser, x * pw, (1 - y - height) * ph);
  const [bx, by] = applyMatrix(toUser, (x + width) * pw, (1 - y) * ph);
  const box = [Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)] as const;
  page.setCropBox(...box);
  page.setMediaBox(...box);
  return { bytes: await saveCompact(doc), rect: { x, y, width, height } };
}

// =========================================================================
// FULL DOCUMENT COMPILER (EXPORTS ALL EDITS, ANNOTATIONS, FORMS & REDACTIONS)
// =========================================================================

export interface CompileOptions {
  flattenForms?: boolean;
  sanitizeMetadata?: boolean;
  /** Páginas que se convierten en imagen para eliminar un original que no se puede borrar. */
  rasterizePages?: number[];
}

export interface CompileResult {
  bytes: Uint8Array;
  /** Páginas en las que parte del contenido sustituido sigue dentro del archivo. */
  unresolvedPages: number[];
}

interface Frame {
  /** Espacio local (contenido derecho, origen abajo-izquierda) → espacio visible de la página. */
  matrix: Matrix;
  w: number;
  h: number;
}

/** Marco derecho de una caja: el contenido girado se dibuja como si no lo estuviera. */
function boxFrame(box: NormRect, turn: number, pw: number, ph: number): Frame {
  const x = box.x * pw;
  const w = box.width * pw;
  const h = box.height * ph;
  const y = ph - (box.y + box.height) * ph;
  if (turn === 90) return { matrix: [0, -1, 1, 0, x, y + h], w: h, h: w };
  if (turn === 180) return { matrix: [-1, 0, 0, -1, x + w, y + h], w, h };
  if (turn === 270) return { matrix: [0, 1, -1, 0, x + w, y], w: h, h: w };
  return { matrix: [1, 0, 0, 1, x, y], w, h };
}

async function drawInFrame(page: PDFPage, m: Matrix, draw: () => void | Promise<void>) {
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...m));
  await draw();
  page.pushOperators(popGraphicsState());
}

const overlaps = (a: NormRect, b: NormRect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Texto de cada página sin espacios, para comprobar qué ha quedado dentro del archivo. */
async function squashedPageText(proxy: pdfjsLib.PDFDocumentProxy, pageIndex: number): Promise<string> {
  const content = await (await proxy.getPage(pageIndex + 1)).getTextContent();
  return content.items.map((i) => ('str' in i ? i.str : '')).join('').replace(/\s+/g, '');
}

/**
 * Elimina el texto original de los bloques editados y devuelve las páginas donde no se ha
 * podido: texto dentro de una imagen, dibujado como trazos o con una codificación desconocida.
 */
async function removeReplacedText(pdfDoc: PDFDocument, tab: DocumentTab): Promise<Set<number>> {
  const byPage = new Map<number, NativeTextBlock[]>();
  for (const b of tab.nativeTextBlocks) {
    if (!b.isModified && !b.isDeleted) continue;
    byPage.set(b.pageIndex, [...(byPage.get(b.pageIndex) ?? []), b]);
  }
  if (byPage.size === 0) return new Set();

  const pages = pdfDoc.getPages();
  const unresolved = new Set<number>();
  const squash = (s: string) => s.replace(/\s+/g, '');
  for (const [p, blocks] of byPage) {
    if (!pages[p]) continue;
    const results = removeTextInRegions(pdfDoc, pages[p], blocks);
    results.forEach((r, i) => {
      const expected = squash(blocks[i].originalText).length;
      const stillInImage = r.overImage && (r.removed === 0 || r.removedInvisible);
      if (stillInImage || r.removed < expected * 0.5) unresolved.add(p);
    });
  }
  stripStructureText(pdfDoc);

  // Comprobación independiente: se vuelve a leer el archivo y se busca el texto eliminado.
  const toCheck = [...byPage].filter(([p]) => pages[p] && !unresolved.has(p));
  if (toCheck.length > 0) {
    const before = await loadPdfProxy(tab.pdfBytes);
    const after = await loadPdfProxy(await pdfDoc.save({ updateFieldAppearances: false }));
    try {
      for (const [p, blocks] of toCheck) {
        const was = await squashedPageText(before, p);
        const is = await squashedPageText(after, p);
        const wanted = new Map<string, number>();
        for (const b of blocks) {
          const text = squash(b.originalText);
          if (text) wanted.set(text, (wanted.get(text) ?? 0) + 1);
        }
        for (const [text, n] of wanted) {
          const had = was.split(text).length - 1;
          if (had > 0 && is.split(text).length - 1 > had - n) unresolved.add(p);
        }
      }
    } finally {
      await Promise.all([before.destroy(), after.destroy()]);
    }
  }
  return unresolved;
}

/** Quita de una página sus campos de formulario, también del árbol donde se guarda su valor. */
function detachWidgets(pdfDoc: PDFDocument, page: PDFPage) {
  const annots = page.node.lookup(PDFName.of('Annots'));
  if (!(annots instanceof PDFArray)) return;
  const gone = new Set<unknown>();
  for (let i = 0; i < annots.size(); i++) gone.add(annots.lookup(i));
  const prune = (list: PDFArray) => {
    for (let i = list.size() - 1; i >= 0; i--) {
      const field = list.lookup(i);
      if (!(field instanceof PDFDict)) continue;
      const kids = field.lookup(PDFName.of('Kids'));
      if (kids instanceof PDFArray) prune(kids);
      if (gone.has(field) || (kids instanceof PDFArray && kids.size() === 0)) list.remove(i);
    }
  };
  const form = pdfDoc.catalog.lookup(PDFName.of('AcroForm'));
  const fields = form instanceof PDFDict ? form.lookup(PDFName.of('Fields')) : undefined;
  if (fields instanceof PDFArray) prune(fields);
}

/** Sustituye todo el contenido de una página por su imagen, con las censuras ya quemadas. */
async function rasterizePage(
  pdfDoc: PDFDocument,
  proxy: pdfjsLib.PDFDocumentProxy,
  pageIndex: number,
  redactions: PdfOverlayObject[]
) {
  const source = await proxy.getPage(pageIndex + 1);
  const base = source.getViewport({ scale: 1 });
  const viewport = source.getViewport({ scale: Math.min(2.2, 8000 / Math.max(base.width, base.height)) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await source.render({
    canvasContext: ctx,
    viewport,
    // Sin censuras, los campos y enlaces siguen vivos encima de la imagen.
    annotationMode: redactions.length ? pdfjsLib.AnnotationMode.ENABLE : pdfjsLib.AnnotationMode.DISABLE,
  }).promise;

  for (const red of redactions) {
    const { width: cw, height: ch } = canvas;
    ctx.fillStyle = '#000000';
    ctx.fillRect(red.x * cw, red.y * ch, red.width * cw, red.height * ch);
    if (!red.overlayLabel) continue;
    const turn = red.rotation ?? 0;
    const [lw, lh] = turn % 180 === 0 ? [red.width * cw, red.height * ch] : [red.height * ch, red.width * cw];
    ctx.save();
    ctx.translate((red.x + red.width / 2) * cw, (red.y + red.height / 2) * ch);
    ctx.rotate((turn * Math.PI) / 180);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.max(11, Math.min(20, Math.floor(lh * 0.55)))}px monospace`;
    ctx.fillText(red.overlayLabel, -lw / 2 + 6, lh * 0.22);
    ctx.restore();
  }

  const image = await pdfDoc.embedPng(canvas.toDataURL('image/png'));
  const page = pdfDoc.getPages()[pageIndex];
  const { pw, ph, toUser } = pageGeometry(page);
  if (redactions.length) detachWidgets(pdfDoc, page);
  const keep = new Set(['Type', 'Parent', 'MediaBox', 'CropBox', 'Rotate', 'UserUnit']);
  if (!redactions.length) keep.add('Annots');
  pinInheritedAttributes(page);
  for (const key of page.node.keys()) if (!keep.has(key.decodeText())) page.node.delete(key);

  const { context } = pdfDoc;
  const [a, b, c, d, e, f] = multiply([pw, 0, 0, ph, 0, 0], toUser);
  const stream = context.flateStream(`q ${[a, b, c, d, e, f].map((n) => n.toFixed(4)).join(' ')} cm /Img Do Q`);
  page.node.set(PDFName.of('Contents'), context.register(stream));
  page.node.set(PDFName.of('Resources'), context.obj({ XObject: { Img: image.ref } }));
}

/** Lo censurado puede repetirse fuera de la página: marcadores, título, XMP o accesibilidad. */
function scrubHiddenCopies(pdfDoc: PDFDocument, isSecret: (value: string) => boolean) {
  stripStructureText(pdfDoc);
  for (const [, obj] of pdfDoc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict)) continue;
    for (const key of ['Title', 'Subject', 'Keywords', 'Author', 'Alt']) {
      const value = obj.lookup(PDFName.of(key));
      if ((value instanceof PDFString || value instanceof PDFHexString) && isSecret(value.decodeText())) {
        obj.set(PDFName.of(key), PDFHexString.fromText(REDACTED));
      }
    }
  }
  pdfDoc.catalog.delete(PDFName.of('Metadata'));
}

export async function compileFinalPdf(tab: DocumentTab, options: CompileOptions = {}): Promise<CompileResult> {
  const redactionsByPage = new Map<number, PdfOverlayObject[]>();
  for (const r of appliedRedactions(tab)) {
    redactionsByPage.set(r.pageIndex, [...(redactionsByPage.get(r.pageIndex) ?? []), r]);
  }
  const rasterPages = new Set([...redactionsByPage.keys(), ...(options.rasterizePages ?? [])]);

  let pdfDoc = await PDFDocument.load(tab.pdfBytes);
  const stillThere = await removeReplacedText(pdfDoc, tab);
  const unresolvedPages = [...stillThere].filter((p) => !rasterPages.has(p)).sort((a, b) => a - b);

  // Primero lo que debe quedar debajo de las censuras: textos editados y todo lo dibujado
  // en esas páginas. Así nada tapado sobrevive ni se pinta por encima del negro.
  await drawNativeEdits(pdfDoc, tab, stillThere);
  const goesUnder = (o: PdfOverlayObject) => {
    const reds = redactionsByPage.get(o.pageIndex);
    return Boolean(reds) && (o.kind !== 'form-field' || reds!.some((r) => overlaps(o, r)));
  };
  const objects = tab.objects.filter(
    (o) => o.visible !== false && !(o.kind === 'redaction' && o.redactionApplied)
  );
  if (rasterPages.size > 0) {
    await drawObjects(pdfDoc, objects.filter(goesUnder), true);
    const staged = await pdfDoc.save({ updateFieldAppearances: false });
    const proxy = await loadPdfProxy(staged);
    pdfDoc = await PDFDocument.load(staged);
    try {
      for (const p of rasterPages) {
        if (p < proxy.numPages) await rasterizePage(pdfDoc, proxy, p, redactionsByPage.get(p) ?? []);
      }
    } finally {
      await proxy.destroy();
    }
    if (redactionsByPage.size > 0) scrubHiddenCopies(pdfDoc, redactedTextMatcher(tab));
  }
  await drawObjects(pdfDoc, objects.filter((o) => !goesUnder(o)), Boolean(options.flattenForms));

  if (options.flattenForms) {
    try {
      pdfDoc.getForm().flatten();
    } catch {
      // Safe fallback
    }
  }

  // Marca de agua, encabezados y numeración
  const fontSans = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);
  const pages = pdfDoc.getPages();
  if (tab.watermark.enabled || tab.headerFooter.enabled || tab.bates.enabled) {
    for (const [pIdx, page] of pages.entries()) {
      const { pw, ph, toUser } = pageGeometry(page);
      await drawInFrame(page, toUser, () => {
        applyWatermarkToPage(page, pw, ph, tab.watermark, fontSansBold);
        applyHeaderFooterToPage(page, pw, ph, pIdx + 1, pages.length, tab.headerFooter, fontSans);
        applyBatesToPage(page, pw, ph, pIdx, tab.bates, fontMono);
      });
    }
  }

  // Metadata Management / Sanitization
  if (options.sanitizeMetadata) {
    pdfDoc.catalog.delete(PDFName.of('Metadata'));
    pdfDoc.setTitle('');
    pdfDoc.setAuthor('');
    pdfDoc.setSubject('');
    pdfDoc.setKeywords([]);
    pdfDoc.setCreator('Sanitized PDF');
    pdfDoc.setProducer('Sanitized PDF');
  } else {
    const isSecret = redactedTextMatcher(tab);
    pdfDoc.setTitle(isSecret(tab.metadata.title) ? REDACTED : sanitizeWinAnsi(tab.metadata.title));
    pdfDoc.setAuthor(sanitizeWinAnsi(tab.metadata.author));
    pdfDoc.setSubject(sanitizeWinAnsi(tab.metadata.subject));
    if (tab.metadata.keywords) {
      pdfDoc.setKeywords(tab.metadata.keywords.split(',').map((k) => sanitizeWinAnsi(k.trim())));
    }
  }

  return { bytes: await saveCompact(pdfDoc), unresolvedPages };
}

const STANDARD_FONTS = {
  sans: [
    StandardFonts.Helvetica,
    StandardFonts.HelveticaBold,
    StandardFonts.HelveticaOblique,
    StandardFonts.HelveticaBoldOblique,
  ],
  serif: [
    StandardFonts.TimesRoman,
    StandardFonts.TimesRomanBold,
    StandardFonts.TimesRomanItalic,
    StandardFonts.TimesRomanBoldItalic,
  ],
  mono: [
    StandardFonts.Courier,
    StandardFonts.CourierBold,
    StandardFonts.CourierOblique,
    StandardFonts.CourierBoldOblique,
  ],
  signature: Array(4).fill(StandardFonts.TimesRomanItalic) as StandardFonts[],
};

/** Reparte las fuentes estándar, incrustando solo las que se usan. */
function fontPicker(pdfDoc: PDFDocument) {
  const cache = new Map<StandardFonts, Promise<PDFFont>>();
  return (style: { fontFamily?: keyof typeof STANDARD_FONTS; bold?: boolean; italic?: boolean }) => {
    const name = STANDARD_FONTS[style.fontFamily ?? 'sans'][(style.bold ? 1 : 0) + (style.italic ? 2 : 0)];
    if (!cache.has(name)) cache.set(name, pdfDoc.embedFont(name));
    return cache.get(name)!;
  };
}

/** `stillThere`: páginas donde el original no se pudo quitar y hay que taparlo. */
async function drawNativeEdits(pdfDoc: PDFDocument, tab: DocumentTab, stillThere: Set<number>) {
  const edits = tab.nativeTextBlocks.filter((b) => b.isModified || b.isDeleted);
  if (edits.length === 0) return;
  const pickFont = fontPicker(pdfDoc);
  const pages = pdfDoc.getPages();

  for (const blk of edits) {
    const page = pages[blk.pageIndex];
    if (!page) continue;
    const { pw, ph, toUser } = pageGeometry(page);
    const turn = blk.rotation ?? 0;
    const { matrix, w, h } = boxFrame(blk, turn, pw, ph);
    // Espacio libre desde el inicio del texto hasta el borde de la página, en su dirección.
    const room =
      turn === 90
        ? (1 - blk.y) * ph
        : turn === 180
          ? (blk.x + blk.width) * pw
          : turn === 270
            ? (blk.y + blk.height) * ph
            : (1 - blk.x) * pw;

    await drawInFrame(page, multiply(matrix, toUser), async () => {
      if (!blk.originalText || stillThere.has(blk.pageIndex)) {
        const bg = hexToRgbNormalized(blk.bgColor || '#ffffff');
        page.drawRectangle({ x: -1, y: -1, width: w + 2, height: h + 2, color: rgb(bg.r, bg.g, bg.b) });
      }
      if (blk.isDeleted || !blk.currentText.trim()) return;
      const c = hexToRgbNormalized(blk.color || '#111827');
      page.drawText(sanitizeWinAnsi(blk.currentText), {
        x: 0,
        y: h * (1 - (blk.baseline ?? 0.84)),
        size: blk.fontSizePt,
        font: await pickFont(blk),
        color: rgb(c.r, c.g, c.b),
        maxWidth: Math.max(w, blk.currentText.length * blk.fontSizePt * 0.45, room - 20),
      });
    });
  }
}

/** Coloca un campo interactivo: su rectángulo va en coordenadas del PDF, no en las visibles. */
function placeField(
  field: PDFTextField | PDFDropdown | PDFCheckBox,
  page: PDFPage,
  frame: Matrix,
  width: number,
  height: number
) {
  const [ax, ay] = applyMatrix(frame, 0, 0);
  const [bx, by] = applyMatrix(frame, width, height);
  const angle = (Math.round((Math.atan2(frame[1], frame[0]) * 180) / Math.PI / 90) * 90 + 360) % 360;
  field.addToPage(page, { x: 0, y: 0, width, height, rotate: degrees(angle) });
  const widgets = field.acroField.getWidgets();
  widgets[widgets.length - 1].setRectangle({
    x: Math.min(ax, bx),
    y: Math.min(ay, by),
    width: Math.abs(bx - ax),
    height: Math.abs(by - ay),
  });
}

async function drawObjects(pdfDoc: PDFDocument, objects: PdfOverlayObject[], staticFields: boolean) {
  if (objects.length === 0) return;
  const fontSans = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);
  const fontSignature = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);
  const pickFont = fontPicker(pdfDoc);
  const pages = pdfDoc.getPages();

  for (const obj of objects) {
    const page = pages[obj.pageIndex];
    if (!page) continue;
    const { pw, ph, toUser } = pageGeometry(page);
    const byPoints = ['line', 'arrow', 'freehand', 'measurement'].includes(obj.kind);
    const box = boxFrame(obj, obj.rotation ?? 0, pw, ph);
    const frame = byPoints ? toUser : multiply(box.matrix, toUser);
    const { w, h } = box;
    const x = 0;
    const y = 0;
    const c = hexToRgbNormalized(obj.color || '#2563eb');
    const opacity = obj.opacity ?? 1;

    if (obj.kind === 'form-field' && !staticFields) {
      const form = pdfDoc.getForm();
      const baseName = sanitizeWinAnsi(obj.fieldName || `field_${obj.id}`).replace(/[\s.]+/g, '_');
      // Dos campos con el mismo nombre harían que uno desapareciera.
      let fname = baseName;
      for (let n = 2; form.getFieldMaybe(fname); n++) fname = `${baseName}_${n}`;
      if (obj.fieldType === 'checkbox') {
        const cb = form.createCheckBox(fname);
        placeField(cb, page, frame, Math.max(14, w), Math.max(14, h));
        if (obj.fieldValue === true) cb.check();
      } else if (obj.fieldType === 'dropdown') {
        const dd = form.createDropdown(fname);
        const opts = obj.fieldOptions?.length ? obj.fieldOptions : ['Opción 1', 'Opción 2'];
        dd.addOptions(opts.map(sanitizeWinAnsi));
        if (typeof obj.fieldValue === 'string' && opts.includes(obj.fieldValue)) {
          dd.select(sanitizeWinAnsi(obj.fieldValue));
        }
        placeField(dd, page, frame, w, h);
      } else {
        const tf = form.createTextField(fname);
        if (typeof obj.fieldValue === 'string') tf.setText(sanitizeWinAnsi(obj.fieldValue));
        placeField(tf, page, frame, w, h);
      }
      continue;
    }

    await drawInFrame(page, frame, async () => {
      switch (obj.kind) {
        case 'highlight': {
          page.drawRectangle({
            x,
            y,
            width: w,
            height: h,
            color: rgb(c.r, c.g, c.b),
            opacity: 0.35,
          });
          break;
        }
        case 'underline': {
          page.drawLine({
            start: { x, y },
            end: { x: x + w, y },
            thickness: 1.8,
            color: rgb(c.r, c.g, c.b),
            opacity,
          });
          break;
        }
        case 'strikeout': {
          page.drawLine({
            start: { x, y: y + h * 0.45 },
            end: { x: x + w, y: y + h * 0.45 },
            thickness: 1.8,
            color: rgb(c.r, c.g, c.b),
            opacity,
          });
          break;
        }
        case 'rect':
        case 'cloud': {
          const fc = obj.fillColor ? hexToRgbNormalized(obj.fillColor) : null;
          page.drawRectangle({
            x,
            y,
            width: w,
            height: h,
            borderColor: rgb(c.r, c.g, c.b),
            borderWidth: obj.strokeWidth || 2,
            borderDashArray: obj.kind === 'cloud' ? [6, 4] : undefined,
            color: fc ? rgb(fc.r, fc.g, fc.b) : undefined,
            opacity: fc ? 0.2 : undefined,
            borderOpacity: opacity,
          });
          break;
        }
        case 'ellipse': {
          page.drawEllipse({
            x: x + w / 2,
            y: y + h / 2,
            xScale: w / 2,
            yScale: h / 2,
            borderColor: rgb(c.r, c.g, c.b),
            borderWidth: obj.strokeWidth || 2,
            borderOpacity: opacity,
          });
          break;
        }
        case 'line':
        case 'arrow':
        case 'freehand':
        case 'measurement': {
          const pts = obj.points || [];
          for (let i = 0; i < pts.length - 1; i++) {
            const pA = { x: pts[i].x * pw, y: ph - pts[i].y * ph };
            const pB = { x: pts[i + 1].x * pw, y: ph - pts[i + 1].y * ph };
            page.drawLine({
              start: pA,
              end: pB,
              thickness: obj.strokeWidth || 2,
              color: rgb(c.r, c.g, c.b),
              opacity,
            });
          }
          if (obj.kind === 'measurement' && obj.measurementKind === 'area' && pts.length >= 3) {
            const pFirst = { x: pts[0].x * pw, y: ph - pts[0].y * ph };
            const pLast = { x: pts[pts.length - 1].x * pw, y: ph - pts[pts.length - 1].y * ph };
            page.drawLine({
              start: pLast,
              end: pFirst,
              thickness: obj.strokeWidth || 2,
              color: rgb(c.r, c.g, c.b),
              opacity,
            });
          }
          if (obj.kind === 'measurement' && obj.measuredLabel && pts.length > 0) {
            const midPt = pts[Math.floor(pts.length / 2)];
            const lx = midPt.x * pw;
            const ly = ph - midPt.y * ph + 6;
            page.drawRectangle({
              x: lx - 2,
              y: ly - 2,
              width: obj.measuredLabel.length * 5.8 + 8,
              height: 14,
              color: rgb(1, 1, 1),
              borderColor: rgb(c.r, c.g, c.b),
              borderWidth: 0.8,
            });
            page.drawText(sanitizeWinAnsi(obj.measuredLabel), {
              x: lx + 2,
              y: ly + 1.5,
              size: 8.5,
              font: fontSansBold,
              color: rgb(c.r, c.g, c.b),
            });
          }
          break;
        }
        case 'text':
        case 'callout':
        case 'sticky-note': {
          if (obj.kind === 'callout' || obj.kind === 'sticky-note') {
            const bg = obj.kind === 'sticky-note' ? rgb(1, 0.96, 0.72) : rgb(0.96, 0.98, 1);
            page.drawRectangle({
              x,
              y,
              width: Math.max(w, 95),
              height: Math.max(h, 26),
              color: bg,
              borderColor: rgb(c.r, c.g, c.b),
              borderWidth: 1.2,
            });
          }
          if (obj.text) {
            const fSize = obj.fontSize || 11;
            const fnt = await pickFont(obj);
            page.drawText(sanitizeWinAnsi(obj.text), {
              x: x + (obj.kind === 'text' ? 0 : 5),
              y: y + Math.max(4, h - fSize - 4),
              size: fSize,
              font: fnt,
              color: rgb(c.r, c.g, c.b),
              maxWidth: Math.max(w, 220),
            });
          }
          break;
        }
        case 'stamp': {
          const label = obj.stampPreset || obj.text || 'APROBADO';
          page.drawRectangle({
            x,
            y,
            width: w,
            height: h,
            borderColor: rgb(c.r, c.g, c.b),
            borderWidth: 2.2,
            opacity: 0.9,
          });
          page.drawText(sanitizeWinAnsi(label), {
            x: x + 8,
            y: y + h * 0.44,
            size: Math.max(10, Math.min(18, h * 0.36)),
            font: fontSansBold,
            color: rgb(c.r, c.g, c.b),
          });
          if (obj.includeTimestamp) {
            const ts = new Date().toLocaleDateString('es-ES');
            page.drawText(`Fecha: ${ts}`, {
              x: x + 8,
              y: y + 6,
              size: 7.5,
              font: fontMono,
              color: rgb(c.r, c.g, c.b),
            });
          }
          break;
        }
        case 'redaction': {
          page.drawRectangle({
            x,
            y,
            width: w,
            height: h,
            color: obj.redactionApplied ? rgb(0, 0, 0) : undefined,
            borderColor: rgb(0.85, 0.1, 0.1),
            borderWidth: obj.redactionApplied ? 0 : 1.5,
          });
          if (obj.redactionApplied && obj.overlayLabel) {
            page.drawText(sanitizeWinAnsi(obj.overlayLabel), {
              x: x + 4,
              y: y + h * 0.25,
              size: Math.max(7, Math.min(11, h * 0.55)),
              font: fontMono,
              color: rgb(1, 1, 1),
            });
          }
          break;
        }
        case 'image':
        case 'signature': {
          if (obj.imageDataUrl) {
            try {
              const img = obj.imageDataUrl.startsWith('data:image/jpeg')
                ? await pdfDoc.embedJpg(obj.imageDataUrl)
                : await pdfDoc.embedPng(obj.imageDataUrl);
              // Igual que en pantalla: centrada en su recuadro y sin deformar.
              const { width, height } = img.scaleToFit(w, h);
              page.drawImage(img, { x: x + (w - width) / 2, y: y + (h - height) / 2, width, height, opacity });
            } catch {
              // Fallback for typed signatures without imageDataUrl
            }
          } else if (obj.text) {
            page.drawText(sanitizeWinAnsi(obj.text), {
              x,
              y: y + h * 0.25,
              size: obj.fontSize || 22,
              font: fontSignature,
              color: rgb(c.r, c.g, c.b),
            });
          }
          break;
        }
        case 'form-field': {
          page.drawRectangle({
            x,
            y,
            width: w,
            height: h,
            color: rgb(0.96, 0.98, 1),
            borderColor: rgb(0.65, 0.72, 0.84),
            borderWidth: 0.8,
          });
          const valStr =
            typeof obj.fieldValue === 'boolean' ? (obj.fieldValue ? '[X]' : '[ ]') : String(obj.fieldValue || '');
          page.drawText(sanitizeWinAnsi(valStr), {
            x: x + 4,
            y: y + h * 0.25,
            size: 10,
            font: fontSans,
            color: rgb(0.1, 0.14, 0.22),
          });
          break;
        }
        default:
          break;
      }
    });
  }
}

function applyWatermarkToPage(
  page: ReturnType<PDFDocument['getPages']>[number],
  pw: number,
  ph: number,
  wm: WatermarkConfig,
  font: Awaited<ReturnType<PDFDocument['embedFont']>>
) {
  if (!wm.enabled || !wm.text.trim()) return;
  const c = hexToRgbNormalized(wm.color || '#64748b');
  const txt = sanitizeWinAnsi(wm.text);

  if (wm.tiled) {
    for (let x = 60; x < pw; x += 210) {
      for (let y = 90; y < ph; y += 190) {
        page.drawText(txt, {
          x,
          y,
          size: Math.max(16, wm.fontSize * 0.55),
          font,
          color: rgb(c.r, c.g, c.b),
          opacity: wm.opacity,
          rotate: degrees(wm.rotation),
        });
      }
    }
  } else {
    page.drawText(txt, {
      x: pw * 0.2,
      y: ph * 0.42,
      size: wm.fontSize,
      font,
      color: rgb(c.r, c.g, c.b),
      opacity: wm.opacity,
      rotate: degrees(wm.rotation),
    });
  }
}

function applyHeaderFooterToPage(
  page: ReturnType<PDFDocument['getPages']>[number],
  pw: number,
  ph: number,
  pageNum: number,
  totalPages: number,
  hf: HeaderFooterConfig,
  font: Awaited<ReturnType<PDFDocument['embedFont']>>
) {
  if (!hf.enabled) return;
  const c = hexToRgbNormalized(hf.color || '#475569');
  const resolveTokens = (str: string) =>
    sanitizeWinAnsi(
      str
        .replace(/\{page\}/gi, String(pageNum))
        .replace(/\{total\}/gi, String(totalPages))
        .replace(/\{date\}/gi, new Date().toLocaleDateString('es-ES'))
    );

  const size = hf.fontSize || 9;
  const col = rgb(c.r, c.g, c.b);

  if (hf.headerLeft) page.drawText(resolveTokens(hf.headerLeft), { x: 36, y: ph - 24, size, font, color: col });
  if (hf.headerCenter)
    page.drawText(resolveTokens(hf.headerCenter), { x: pw / 2 - 45, y: ph - 24, size, font, color: col });
  if (hf.headerRight)
    page.drawText(resolveTokens(hf.headerRight), { x: pw - 145, y: ph - 24, size, font, color: col });

  if (hf.footerLeft) page.drawText(resolveTokens(hf.footerLeft), { x: 36, y: 18, size, font, color: col });
  if (hf.footerCenter)
    page.drawText(resolveTokens(hf.footerCenter), { x: pw / 2 - 45, y: 18, size, font, color: col });
  if (hf.footerRight) page.drawText(resolveTokens(hf.footerRight), { x: pw - 145, y: 18, size, font, color: col });
}

function applyBatesToPage(
  page: ReturnType<PDFDocument['getPages']>[number],
  pw: number,
  ph: number,
  pageIndex: number,
  bates: BatesConfig,
  font: Awaited<ReturnType<PDFDocument['embedFont']>>
) {
  if (!bates.enabled) return;
  const numStr = String(bates.startNumber + pageIndex).padStart(bates.digits, '0');
  const stamp = sanitizeWinAnsi(`${bates.prefix}${numStr}${bates.suffix}`);

  const isTop = bates.position.startsWith('top');
  const isRight = bates.position.endsWith('right');
  const x = isRight ? pw - stamp.length * 6.2 - 34 : 34;
  const y = isTop ? ph - 22 : 16;

  page.drawText(stamp, {
    x,
    y,
    size: 9.5,
    font,
    color: rgb(0.12, 0.22, 0.52),
  });
}
