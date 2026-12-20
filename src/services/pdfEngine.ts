import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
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
} from '../types/pdf';
import { sanitizeWinAnsi } from './demoPdfGenerator';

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

export async function extractAllNativeTextBlocks(
  pdfProxy: pdfjsLib.PDFDocumentProxy
): Promise<NativeTextBlock[]> {
  const allBlocks: NativeTextBlock[] = [];

  for (let p = 0; p < pdfProxy.numPages; p++) {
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
      fontName: string;
    }

    const rawChunks: RawChunk[] = [];
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontHeight = Math.max(6, Math.hypot(tx[2], tx[3]) || Math.abs(item.height) || 10);
      const x = tx[4];
      const yBaseline = tx[5];
      const yTop = yBaseline - fontHeight * 0.85;
      const w = Math.max(8, item.width * viewport.scale || item.str.length * fontHeight * 0.52);

      rawChunks.push({
        str: item.str,
        x,
        yTop,
        w,
        h: fontHeight * 1.15,
        fontSize: Math.round(fontHeight * 10) / 10,
        fontName: item.fontName || '',
      });
    }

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
      } else {
        merged.push({ ...chunk });
      }
    }

    merged.forEach((m, idx) => {
      const lowerFont = m.fontName.toLowerCase();
      const isBold = lowerFont.includes('bold') || m.fontSize >= 12.2 || /^[0-9]+\.\s+[A-ZÁÉÍÓÚÑ\s]{4,}/.test(m.str);
      const isMono = lowerFont.includes('courier') || lowerFont.includes('mono');
      allBlocks.push({
        id: `ntb-p${p}-${idx}`,
        pageIndex: p,
        originalText: m.str,
        currentText: m.str,
        x: Math.max(0, Math.min(0.98, m.x / viewport.width)),
        y: Math.max(0, Math.min(0.98, m.yTop / viewport.height)),
        width: Math.min(1 - m.x / viewport.width, Math.max(0.03, m.w / viewport.width)),
        height: Math.min(0.25, Math.max(0.014, m.h / viewport.height)),
        fontSizePt: m.fontSize,
        fontFamily: isMono ? 'mono' : 'sans',
        color: '#1e293b',
        bold: isBold,
        italic: lowerFont.includes('italic') || lowerFont.includes('oblique'),
        isModified: false,
        isDeleted: false,
      });
    });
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
  const doc = await PDFDocument.load(pdfBytes);
  for (const idx of pageIndices) {
    const page = doc.getPage(idx);
    if (page) {
      const current = page.getRotation().angle;
      const next = (((current + deltaDegrees) % 360) + 360) % 360;
      page.setRotation(degrees(next));
    }
  }
  return await doc.save();
}

export async function deletePdfPages(pdfBytes: Uint8Array, indicesToDelete: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  if (indicesToDelete.length >= doc.getPageCount()) {
    throw new Error('El documento debe conservar al menos una página.');
  }
  const sortedDesc = [...new Set(indicesToDelete)].sort((a, b) => b - a);
  for (const idx of sortedDesc) {
    doc.removePage(idx);
  }
  return await doc.save();
}

export async function reorderPdfPages(pdfBytes: Uint8Array, newOrder: number[]): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(pdfBytes);
  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(srcDoc, newOrder);
  copied.forEach((p) => outDoc.addPage(p));
  return await outDoc.save();
}

export async function insertBlankPdfPage(pdfBytes: Uint8Array, insertAtIndex: number): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  const refPage = doc.getPage(Math.max(0, Math.min(doc.getPageCount() - 1, insertAtIndex - 1)));
  const { width, height } = refPage ? refPage.getSize() : { width: 595.28, height: 841.89 };
  doc.insertPage(Math.max(0, Math.min(doc.getPageCount(), insertAtIndex)), [width, height]);
  return await doc.save();
}

export async function mergePdfs(baseBytes: Uint8Array, extraBytes: Uint8Array, insertAt?: number): Promise<Uint8Array> {
  const baseDoc = await PDFDocument.load(baseBytes);
  const extraDoc = await PDFDocument.load(extraBytes);
  const copied = await baseDoc.copyPages(extraDoc, extraDoc.getPageIndices());
  const targetIdx = insertAt !== undefined ? Math.min(baseDoc.getPageCount(), Math.max(0, insertAt)) : baseDoc.getPageCount();
  copied.forEach((p, i) => baseDoc.insertPage(targetIdx + i, p));
  return await baseDoc.save();
}

export async function extractPdfPages(pdfBytes: Uint8Array, pageIndices: number[]): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(pdfBytes);
  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(srcDoc, pageIndices);
  copied.forEach((p) => outDoc.addPage(p));
  return await outDoc.save();
}

export async function cropPdfPageNormalized(
  pdfBytes: Uint8Array,
  pageIndex: number,
  rect: { x: number; y: number; width: number; height: number }
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  const page = doc.getPage(pageIndex);
  const { width, height } = page.getSize();
  const cropX = rect.x * width;
  const cropW = Math.max(50, rect.width * width);
  const cropH = Math.max(50, rect.height * height);
  const cropY = height - (rect.y + rect.height) * height;
  page.setCropBox(cropX, Math.max(0, cropY), cropW, cropH);
  page.setMediaBox(cropX, Math.max(0, cropY), cropW, cropH);
  return await doc.save();
}

// =========================================================================
// FULL DOCUMENT COMPILER (EXPORTS ALL EDITS, ANNOTATIONS, FORMS & REDACTIONS)
// =========================================================================

export interface CompileOptions {
  flattenForms?: boolean;
  sanitizeMetadata?: boolean;
  burnPermanentRedactions?: boolean;
}

export async function compileFinalPdfBytes(
  tab: DocumentTab,
  options: CompileOptions = {}
): Promise<Uint8Array> {
  let workingBytes = tab.pdfBytes.slice();

  // Step 1: If permanent redactions exist and burnPermanentRedactions is enabled,
  // rasterize affected pages cleanly without underlying hidden text!
  const appliedRedactions = tab.objects.filter(
    (o) => o.kind === 'redaction' && o.redactionApplied && o.visible !== false
  );

  if (options.burnPermanentRedactions && appliedRedactions.length > 0) {
    const redactedPages = new Set(appliedRedactions.map((r) => r.pageIndex));
    const proxy = await loadPdfProxy(workingBytes);
    const srcDoc = await PDFDocument.load(workingBytes);
    const cleanDoc = await PDFDocument.create();

    for (let p = 0; p < srcDoc.getPageCount(); p++) {
      if (!redactedPages.has(p)) {
        const [copied] = await cleanDoc.copyPages(srcDoc, [p]);
        cleanDoc.addPage(copied);
      } else {
        // Rasterize page at high resolution (2.2x) and burn black redaction blocks directly onto pixels
        const pdfJsPage = await proxy.getPage(p + 1);
        const origVp = pdfJsPage.getViewport({ scale: 1 });
        const hiVp = pdfJsPage.getViewport({ scale: 2.2 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(hiVp.width);
        canvas.height = Math.floor(hiVp.height);
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await pdfJsPage.render({ canvasContext: ctx, viewport: hiVp }).promise;

        // Also paint any native text edits on this page before burning redactions
        const pageNativeEdits = tab.nativeTextBlocks.filter(
          (b) => b.pageIndex === p && (b.isModified || b.isDeleted)
        );
        for (const edit of pageNativeEdits) {
          ctx.fillStyle = edit.bgColor || '#ffffff';
          ctx.fillRect(
            edit.x * canvas.width - 2,
            edit.y * canvas.height - 2,
            edit.width * canvas.width + 4,
            edit.height * canvas.height + 4
          );
          if (!edit.isDeleted && edit.currentText.trim()) {
            ctx.fillStyle = edit.color || '#111827';
            ctx.font = `${edit.bold ? 'bold ' : ''}${Math.round(edit.fontSizePt * 2.2)}px sans-serif`;
            ctx.fillText(edit.currentText, edit.x * canvas.width, (edit.y + edit.height * 0.8) * canvas.height);
          }
        }

        // Burn permanent opaque redaction rectangles over the raster pixels
        for (const red of appliedRedactions.filter((r) => r.pageIndex === p)) {
          const rx = red.x * canvas.width;
          const ry = red.y * canvas.height;
          const rw = red.width * canvas.width;
          const rh = red.height * canvas.height;
          ctx.fillStyle = '#000000';
          ctx.fillRect(rx, ry, rw, rh);
          if (red.overlayLabel) {
            ctx.fillStyle = '#ffffff';
            ctx.font = `bold ${Math.max(11, Math.min(20, Math.floor(rh * 0.55)))}px monospace`;
            ctx.fillText(red.overlayLabel, rx + 6, ry + rh * 0.72);
          }
        }

        const pngDataUrl = canvas.toDataURL('image/png');
        const pngImage = await cleanDoc.embedPng(pngDataUrl);
        const newPage = cleanDoc.addPage([origVp.width, origVp.height]);
        newPage.drawImage(pngImage, {
          x: 0,
          y: 0,
          width: origVp.width,
          height: origVp.height,
        });
      }
    }
    workingBytes = new Uint8Array(await cleanDoc.save());
  }

  // Step 2: Load PDFDocument with pdf-lib and draw native edits, overlays, forms, watermarks, Bates & Seal
  const pdfDoc = await PDFDocument.load(workingBytes);
  const fontSans = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontSerif = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);
  const fontSignature = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);

  const redactedSet =
    options.burnPermanentRedactions
      ? new Set(appliedRedactions.map((r) => r.pageIndex))
      : new Set<number>();

  const pages = pdfDoc.getPages();
  const totalPages = pages.length;

  // Apply Native Text Block edits (skip pages already rasterized above)
  for (const blk of tab.nativeTextBlocks) {
    if ((!blk.isModified && !blk.isDeleted) || redactedSet.has(blk.pageIndex)) continue;
    const page = pages[blk.pageIndex];
    if (!page) continue;
    const { width: pw, height: ph } = page.getSize();

    const pdfX = blk.x * pw;
    const boxW = Math.max(blk.width * pw, blk.currentText.length * blk.fontSizePt * 0.45);
    const boxH = blk.height * ph;
    const pdfY = ph - (blk.y + blk.height) * ph;

    // Match original background color (white or tinted/gray table cell)
    const bgRgb = hexToRgbNormalized(blk.bgColor || '#ffffff');
    page.drawRectangle({
      x: Math.max(0, pdfX - 1),
      y: Math.max(0, pdfY - 1),
      width: blk.width * pw + 2,
      height: boxH + 2,
      color: rgb(bgRgb.r, bgRgb.g, bgRgb.b),
    });

    if (!blk.isDeleted && blk.currentText.trim()) {
      const c = hexToRgbNormalized(blk.color || '#111827');
      const chosenFont =
        blk.fontFamily === 'mono'
          ? fontMono
          : blk.fontFamily === 'serif'
            ? fontSerif
            : blk.bold
              ? fontSansBold
              : fontSans;
      page.drawText(sanitizeWinAnsi(blk.currentText), {
        x: pdfX,
        y: pdfY + boxH * 0.16,
        size: blk.fontSizePt,
        font: chosenFont,
        color: rgb(c.r, c.g, c.b),
        maxWidth: Math.max(boxW, pw - pdfX - 20),
      });
    }
  }

  // Apply Overlay Objects
  const form = pdfDoc.getForm();

  for (const obj of tab.objects) {
    if (obj.visible === false) continue;
    if (obj.kind === 'redaction' && options.burnPermanentRedactions && obj.redactionApplied) continue;

    const page = pages[obj.pageIndex];
    if (!page) continue;
    const { width: pw, height: ph } = page.getSize();

    const x = obj.x * pw;
    const w = obj.width * pw;
    const h = obj.height * ph;
    const y = ph - (obj.y + obj.height) * ph;
    const c = hexToRgbNormalized(obj.color || '#2563eb');
    const opacity = obj.opacity ?? 1;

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
          const fnt =
            obj.fontFamily === 'signature'
              ? fontSignature
              : obj.fontFamily === 'mono'
                ? fontMono
                : obj.bold
                  ? fontSansBold
                  : fontSans;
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
            page.drawImage(img, { x, y, width: w, height: h, opacity });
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
        const fname = sanitizeWinAnsi(obj.fieldName || `field_${obj.id}`).replace(/\s+/g, '_');
        if (options.flattenForms) {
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
        } else {
          try {
            if (obj.fieldType === 'checkbox') {
              const cb = form.createCheckBox(fname);
              if (obj.fieldValue === true) cb.check();
              cb.addToPage(page, { x, y, width: Math.max(14, w), height: Math.max(14, h) });
            } else if (obj.fieldType === 'dropdown') {
              const dd = form.createDropdown(fname);
              const opts = obj.fieldOptions?.length ? obj.fieldOptions : ['Opción 1', 'Opción 2'];
              dd.addOptions(opts.map(sanitizeWinAnsi));
              if (typeof obj.fieldValue === 'string' && opts.includes(obj.fieldValue)) {
                dd.select(sanitizeWinAnsi(obj.fieldValue));
              }
              dd.addToPage(page, { x, y, width: w, height: h });
            } else {
              const tf = form.createTextField(fname);
              if (typeof obj.fieldValue === 'string') tf.setText(sanitizeWinAnsi(obj.fieldValue));
              tf.addToPage(page, { x, y, width: w, height: h });
            }
          } catch {
            // Ignore duplicate field name collisions gracefully
          }
        }
        break;
      }
      default:
        break;
    }
  }

  if (options.flattenForms) {
    try {
      form.flatten();
    } catch {
      // Safe fallback
    }
  }

  // Step 3: Apply Watermarks, Headers/Footers, and Legal Bates Numbering across all pages
  pages.forEach((page, pIdx) => {
    const { width: pw, height: ph } = page.getSize();
    applyWatermarkToPage(page, pw, ph, tab.watermark, fontSansBold);
    applyHeaderFooterToPage(page, pw, ph, pIdx + 1, totalPages, tab.headerFooter, fontSans);
    applyBatesToPage(page, pw, ph, pIdx, tab.bates, fontMono);
  });

  // Step 4: Append Cryptographic Verification Seal banner if present
  if (tab.cryptoSeal) {
    const lastPage = pages[pages.length - 1];
    if (lastPage) {
      lastPage.drawRectangle({
        x: 30,
        y: 16,
        width: 535,
        height: 40,
        color: rgb(0.93, 0.98, 0.95),
        borderColor: rgb(0.1, 0.55, 0.35),
        borderWidth: 1,
      });
      lastPage.drawText(
        sanitizeWinAnsi(
          `SELLADO CRIPTOGRAFICAMENTE (ECDSA P-256 + SHA-256) por ${tab.cryptoSeal.signerName} (${tab.cryptoSeal.signerRole})`
        ),
        { x: 38, y: 41, size: 8, font: fontSansBold, color: rgb(0.06, 0.38, 0.22) }
      );
      lastPage.drawText(
        `SHA-256: ${tab.cryptoSeal.sha256Hash.slice(0, 44)}... | KeyID: ${tab.cryptoSeal.publicKeyFingerprint}`,
        { x: 38, y: 26, size: 7.2, font: fontMono, color: rgb(0.15, 0.35, 0.25) }
      );
    }
  }

  // Step 5: Metadata Management / Sanitization
  if (options.sanitizeMetadata) {
    pdfDoc.setTitle('');
    pdfDoc.setAuthor('');
    pdfDoc.setSubject('');
    pdfDoc.setKeywords([]);
    pdfDoc.setCreator('Sanitized PDF');
    pdfDoc.setProducer('Sanitized PDF');
  } else {
    pdfDoc.setTitle(sanitizeWinAnsi(tab.metadata.title));
    pdfDoc.setAuthor(sanitizeWinAnsi(tab.metadata.author));
    pdfDoc.setSubject(sanitizeWinAnsi(tab.metadata.subject));
    if (tab.metadata.keywords) {
      pdfDoc.setKeywords(tab.metadata.keywords.split(',').map((k) => sanitizeWinAnsi(k.trim())));
    }
  }

  return await pdfDoc.save();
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
