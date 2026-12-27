import {
  Document as DocxDocument,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  Table as DocxTable,
  TableCell as DocxTableCell,
  TableRow as DocxTableRow,
  TextRun,
  WidthType,
} from 'docx';
import { OCR_BASE } from './ocrAssets';
import JSZip from 'jszip';
import { PDFDocument, PDFFont, StandardFonts, rgb } from 'pdf-lib';
import { PSM, createWorker } from 'tesseract.js';
import { DocumentTab, ExtractedTable, NativeTextBlock } from '../types/pdf';
import { toPdfImage } from './images';
import { detectTablesFromBlocks, loadPdfProxy, renderPdfPageToDataUrl } from './pdfEngine';
import { sanitizeWinAnsi } from './winAnsi';
import { createXlsx } from './xlsx';

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

type PagePart = { block: NativeTextBlock; table?: undefined } | { table: ExtractedTable; block?: undefined };

/**
 * Contenido de una página en orden de lectura, con cada tabla en su sitio. El texto que ya
 * está dentro de una tabla no se repite suelto.
 */
export function pageParts(tab: DocumentTab, pageIndex: number): PagePart[] {
  const onPage = tab.nativeTextBlocks.filter((b) => b.pageIndex === pageIndex);
  const tables = tab.extractedTables.filter((t) => t.pageIndex === pageIndex);
  const tableOf = new Map<string, ExtractedTable>();
  // Los documentos guardados con versiones anteriores no anotaban qué bloques forman la tabla.
  const detected = tables.some((t) => !t.blockIds) ? detectTablesFromBlocks(onPage, pageIndex + 1) : [];
  tables.forEach((t, i) => (t.blockIds ?? detected[i]?.blockIds ?? []).forEach((id) => tableOf.set(id, t)));

  const parts: PagePart[] = [];
  const placed = new Set<ExtractedTable>();
  const place = (table: ExtractedTable) => {
    if (!placed.has(table)) parts.push({ table });
    placed.add(table);
  };
  onPage
    .filter((b) => !b.isDeleted && b.currentText.trim())
    .sort((a, b) => (Math.abs(a.y - b.y) > 0.008 ? a.y - b.y : a.x - b.x))
    .forEach((block) => {
      const table = tableOf.get(block.id);
      if (table) place(table);
      else parts.push({ block });
    });
  tables.forEach(place);
  return parts;
}

/** Tamaño de letra más usado: lo que lo supera con claridad es un título. */
function bodyFontSize(tab: DocumentTab): number {
  const letters = new Map<number, number>();
  for (const b of tab.nativeTextBlocks) {
    const size = Math.round(b.fontSizePt * 2) / 2;
    letters.set(size, (letters.get(size) ?? 0) + b.currentText.length);
  }
  return [...letters].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
}

const headingLevel = (b: NativeTextBlock, body: number): 0 | 1 | 2 =>
  b.fontSizePt >= body * 1.5 ? 1 : b.fontSizePt >= body * 1.18 ? 2 : 0;

const WORD_FONTS = { sans: 'Arial', serif: 'Times New Roman', mono: 'Courier New' };

/** El texto casi blanco estaba sobre un fondo de color que Word no tendrá. */
function wordColor(hex: string): string | undefined {
  const c = /^#([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (!c) return undefined;
  const channels = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16));
  return Math.min(...channels) > 200 ? undefined : c;
}

export async function exportTabToWordDocx(tab: DocumentTab): Promise<Blob> {
  const children: Array<Paragraph | DocxTable> = [];
  const body = bodyFontSize(tab);

  for (let p = 0; p < tab.pageCount; p++) {
    for (const { block, table } of pageParts(tab, p)) {
      if (block) {
        const level = headingLevel(block, body);
        children.push(
          new Paragraph({
            heading: level === 1 ? HeadingLevel.HEADING_1 : level === 2 ? HeadingLevel.HEADING_2 : undefined,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: block.currentText,
                bold: block.bold,
                italics: block.italic,
                font: WORD_FONTS[block.fontFamily],
                color: wordColor(block.color),
                size: Math.round(block.fontSizePt * 2),
              }),
            ],
          })
        );
        continue;
      }
      children.push(
        new DocxTable({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [table.headers, ...table.rows].map(
            (r, rIdx) =>
              new DocxTableRow({
                children: r.map(
                  (cell) =>
                    new DocxTableCell({
                      children: [
                        new Paragraph({
                          children: [new TextRun({ text: cell || '', bold: rIdx === 0, size: 19 })],
                        }),
                      ],
                    })
                ),
              })
          ),
        }),
        // Sin un párrafo en medio, Word une dos tablas seguidas en una sola.
        new Paragraph({ children: [] })
      );
    }

    if (p < tab.pageCount - 1) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
  }

  const doc = new DocxDocument({
    title: tab.metadata.title || tab.name,
    creator: 'WICER PDF',
    sections: [{ children }],
  });

  return await Packer.toBlob(doc);
}

export function exportTablesToExcelXlsx(tab: DocumentTab): Promise<Blob> {
  const sheets = tab.extractedTables.map((tbl, idx) => ({
    name: tbl.title || `Tabla ${idx + 1}`,
    rows: [tbl.headers, ...tbl.rows],
  }));

  // Also add full structured text inventory sheet
  const textRows: string[][] = [['Pagina', 'Posicion_Y', 'Tamano_Pt', 'Texto']];
  tab.nativeTextBlocks
    .filter((b) => !b.isDeleted && b.currentText.trim())
    .forEach((b) => {
      textRows.push([String(b.pageIndex + 1), b.y.toFixed(3), String(b.fontSizePt), b.currentText]);
    });
  sheets.push({ name: 'Contenido_PDF', rows: textRows });

  return createXlsx(sheets);
}

export function exportTabToMarkdown(tab: DocumentTab): string {
  const lines: string[] = [`# ${tab.metadata.title || tab.name}`, ''];
  const body = bodyFontSize(tab);
  const row = (cells: string[]) => `| ${cells.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`;
  for (let p = 0; p < tab.pageCount; p++) {
    lines.push(`## Página ${p + 1}`, '');
    for (const { block: b, table } of pageParts(tab, p)) {
      if (table) {
        lines.push('', row(table.headers), row(table.headers.map(() => '---')), ...table.rows.map(row), '');
      } else if (headingLevel(b, body)) {
        lines.push(`### ${b.currentText}`, '');
      } else if (b.bold) {
        lines.push(`**${b.currentText.trim()}**  `);
      } else {
        lines.push(b.currentText);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function exportTabToHtml(tab: DocumentTab): string {
  const title = escapeHtml(tab.metadata.title || tab.name);
  const body = bodyFontSize(tab);
  const out: string[] = [`<h1>${title}</h1>`];
  for (let p = 0; p < tab.pageCount; p++) {
    out.push(`<h2>Página ${p + 1}</h2>`);
    for (const { block: b, table } of pageParts(tab, p)) {
      if (table) {
        const row = (cells: string[], tag: string) =>
          `<tr>${cells.map((c) => `<${tag}>${escapeHtml(c)}</${tag}>`).join('')}</tr>`;
        out.push(`<table>${row(table.headers, 'th')}${table.rows.map((r) => row(r, 'td')).join('')}</table>`);
        continue;
      }
      let text = escapeHtml(b.currentText);
      if (b.italic) text = `<em>${text}</em>`;
      if (headingLevel(b, body)) out.push(`<h3>${text}</h3>`);
      else out.push(`<p>${b.bold ? `<strong>${text}</strong>` : text}</p>`);
    }
  }

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>${title}</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 860px; margin: 2rem auto; padding: 0 1.5rem; line-height: 1.6; color: #1e293b; }
  h1, h2, h3 { color: #0f172a; }
  h2 { border-bottom: 1px solid #e2e8f0; padding-bottom: 0.35rem; margin-top: 2rem; }
  table { border-collapse: collapse; margin: 1rem 0; }
  th, td { border: 1px solid #cbd5e1; padding: 0.35rem 0.6rem; text-align: left; }
</style>
</head>
<body>
${out.join('\n')}
</body>
</html>`;
}

export async function exportAllPagesAsImagesZip(pdfBytes: Uint8Array, baseName: string): Promise<Blob> {
  const proxy = await loadPdfProxy(pdfBytes);
  const zip = new JSZip();
  for (let p = 0; p < proxy.numPages; p++) {
    const dataUrl = await renderPdfPageToDataUrl(proxy, p, 2.0, 'image/png');
    const base64 = dataUrl.split(',')[1];
    zip.file(`${baseName}_pagina_${String(p + 1).padStart(2, '0')}.png`, base64, { base64: true });
  }
  return await zip.generateAsync({ type: 'blob' });
}

export async function createPdfFromImages(files: File[]): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  for (const file of files) {
    const { bytes, isPng } = await toPdfImage(file);
    const embedded = isPng ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
    const { width, height } = embedded.scale(1);
    const page = pdfDoc.addPage([width, height]);
    page.drawImage(embedded, { x: 0, y: 0, width, height });
  }
  return await pdfDoc.save();
}

/** Reparte un texto en renglones que caben en `width`; parte las palabras que no caben enteras. */
export function wrapText(text: string, font: PDFFont, size: number, width: number): string[] {
  const fits = (s: string) => font.widthOfTextAtSize(s, size) <= width;
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/(?<=\s)(?=\S)/)) {
    if (fits((line + word).trimEnd())) {
      line += word;
      continue;
    }
    if (line.trim()) lines.push(line.trimEnd());
    line = word;
    while (!fits(line.trimEnd())) {
      let n = line.length - 1;
      while (n > 1 && !fits(line.slice(0, n))) n--;
      lines.push(line.slice(0, n));
      line = line.slice(n);
    }
  }
  if (line.trim() || lines.length === 0) lines.push(line.trimEnd());
  return lines;
}

export async function createPdfFromMarkdownText(title: string, content: string): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(sanitizeWinAnsi(title));
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdfDoc.embedFont(StandardFonts.Courier);
  const [pageW, pageH, margin, top, bottom] = [595.28, 841.89, 45, 790, 55];

  let page = pdfDoc.addPage([pageW, pageH]);
  let y = top;
  let inCode = false;

  for (const raw of content.split(/\r?\n/)) {
    if (/^\s*```/.test(raw)) {
      inCode = !inCode;
      continue;
    }
    const heading = inCode ? null : /^(#{1,6})\s+(.*)$/.exec(raw);
    const bullet = inCode || heading ? null : /^(\s*)(?:[-*+]|(\d+[.)]))\s+(.*)$/.exec(raw);
    const plain = (s: string) =>
      inCode ? s : s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/`([^`]+)`/g, '$1');
    const size = heading ? [16, 13, 11.5][Math.min(2, heading[1].length - 1)] : 10.5;
    const face = heading ? bold : inCode ? mono : font;
    const marker = bullet ? `${bullet[2] ?? '•'} ` : '';
    const nested = bullet ? Math.min(4, Math.floor(bullet[1].replace(/\t/g, '  ').length / 2)) * 14 : 0;
    const left = margin + nested + (marker ? Math.max(12, face.widthOfTextAtSize(marker, size)) : 0);
    const text = sanitizeWinAnsi(plain(heading?.[2] ?? bullet?.[3] ?? raw)).replace(/\t/g, '    ');

    wrapText(text, face, size, pageW - margin - left).forEach((line, i) => {
      if (y < bottom) {
        page = pdfDoc.addPage([pageW, pageH]);
        y = top;
      }
      const style = { y, size, font: face, color: rgb(0.12, 0.16, 0.24) };
      if (i === 0 && marker) page.drawText(marker, { ...style, x: margin + nested });
      if (line.trim()) page.drawText(line, { ...style, x: left });
      y -= size * 1.4;
    });
    y -= size * 0.25;
  }

  return await pdfDoc.save();
}

export type OcrQualityMode = 'fast' | 'balanced' | 'ultra';
export type OcrLayoutMode = 'auto' | 'table-form';

export interface OcrRunOptions {
  lang: 'spa' | 'eng' | 'spa+eng';
  quality: OcrQualityMode;
  layoutMode?: OcrLayoutMode;
}

export interface OcrPageResult {
  pageIndex: number;
  text: string;
  confidence: number;
  engineLabel: string;
  lines: Array<{
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
    fontSizePt: number;
    bgColor: string;
    textColor: string;
  }>;
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Samples the median light background color around a bounding box perimeter
 * so editing a cell on a shaded gray/tinted table preserves the exact original background.
 */
function sampleBoxColors(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  cw: number,
  ch: number
): { bgColor: string; textColor: string } {
  const sx = Math.max(0, Math.floor(x0 - 2));
  const sy = Math.max(0, Math.floor(y0 - 2));
  const sw = Math.max(2, Math.min(cw - sx, Math.ceil(x1 - x0 + 4)));
  const sh = Math.max(2, Math.min(ch - sy, Math.ceil(y1 - y0 + 4)));

  try {
    const data = ctx.getImageData(sx, sy, sw, sh).data;
    let lightR = 0,
      lightG = 0,
      lightB = 0,
      lightCount = 0;
    let darkR = 0,
      darkG = 0,
      darkB = 0,
      darkCount = 0;

    // Sample pixels to find dominant background (brightest 40%) and foreground ink (darkest)
    for (let i = 0; i < data.length; i += 16) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum >= 185) {
        lightR += r;
        lightG += g;
        lightB += b;
        lightCount++;
      } else if (lum < 110) {
        darkR += r;
        darkG += g;
        darkB += b;
        darkCount++;
      }
    }

    const bgColor =
      lightCount > 0 ? rgbToHex(lightR / lightCount, lightG / lightCount, lightB / lightCount) : '#ffffff';
    const textColor =
      darkCount > 0 ? rgbToHex(darkR / darkCount, darkG / darkCount, darkB / darkCount) : '#111827';
    return { bgColor, textColor };
  } catch {
    return { bgColor: '#ffffff', textColor: '#111827' };
  }
}

/**
 * Creates a contrast-enhanced & sharpened grayscale copy of the rendered page
 * specifically for OCR input (leaving the original color canvas intact for color sampling).
 */
function createEnhancedOcrCanvas(srcCanvas: HTMLCanvasElement, strongSharpen: boolean): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = srcCanvas.width;
  out.height = srcCanvas.height;
  const ctx = out.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(srcCanvas, 0, 0);

  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  // Adaptive contrast stretch in luminance space so faint 5pt-7pt letters become crisp black ink
  const factor = strongSharpen ? 1.55 : 1.28;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const stretched = Math.max(0, Math.min(255, (lum - 148) * factor + 158));
    // Gently push near-white paper backgrounds to clean white while keeping dark ink sharp
    const clean = stretched > 224 ? 255 : stretched;
    d[i] = clean;
    d[i + 1] = clean;
    d[i + 2] = clean;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

export async function runLocalOcrOnPdfPage(
  pdfBytes: Uint8Array,
  pageIndex: number,
  options: OcrRunOptions,
  onProgress?: (pct: number, status: string) => void
): Promise<OcrPageResult> {
  const { lang, quality, layoutMode = 'table-form' } = options;

  const qualityPresets: Record<
    OcrQualityMode,
    { scale: number; dpi: string; label: string; enhance: boolean; strong: boolean }
  > = {
    fast: {
      scale: 2.2,
      dpi: '200',
      label: 'Rápido',
      enhance: false,
      strong: false,
    },
    balanced: {
      scale: 3.2,
      dpi: '300',
      label: 'Equilibrado',
      enhance: true,
      strong: false,
    },
    ultra: {
      scale: 4.2,
      dpi: '420',
      label: 'Máxima precisión',
      enhance: true,
      strong: true,
    },
  };

  const proxy = await loadPdfProxy(pdfBytes);
  const page = await proxy.getPage(pageIndex + 1);
  const baseVp = page.getViewport({ scale: 1 });

  const preset = qualityPresets[quality];
  onProgress?.(6, 'Preparando la página…');

  const vp = page.getViewport({ scale: preset.scale });
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = Math.floor(vp.width);
  colorCanvas.height = Math.floor(vp.height);
  const colorCtx = colorCanvas.getContext('2d', { willReadFrequently: true })!;
  colorCtx.fillStyle = '#ffffff';
  colorCtx.fillRect(0, 0, colorCanvas.width, colorCanvas.height);
  await page.render({ canvasContext: colorCtx, viewport: vp }).promise;

  const ocrInputCanvas = preset.enhance ? createEnhancedOcrCanvas(colorCanvas, preset.strong) : colorCanvas;

  onProgress?.(18, 'Preparando el lector de texto…');

  const worker = await createWorker(lang, 1, {
    // Todo sale del propio dominio. Los tres niveles leen el mismo modelo de idioma y cambian la
    // resolución y la limpieza de la imagen, así que no hay copias que puedan confundirse.
    workerPath: `${OCR_BASE}/worker.min.js`,
    corePath: OCR_BASE,
    langPath: OCR_BASE,
    workerBlobURL: false,
    // La copia para usarlo sin conexión la guarda el Service Worker.
    cacheMethod: 'none',
    logger: (m) => {
      if (typeof m.progress === 'number') {
        onProgress?.(Math.min(96, Math.round(18 + m.progress * 78)), m.status === 'recognizing text' ? 'Reconociendo el texto…' : 'Preparando el lector de texto…');
      }
    },
  });

  try {
    await worker.setParameters({
      tessedit_pageseg_mode: layoutMode === 'table-form' ? PSM.SPARSE_TEXT : PSM.AUTO,
      preserve_interword_spaces: '1',
      user_defined_dpi: preset.dpi,
    });

    const ret = await worker.recognize(ocrInputCanvas);

    // Group words into table-cell-aware phrases (so columns stay separate and never overwrite table borders!)
    const rawWords = (ret.data.words || [])
      .filter((w) => {
        const txt = (w.text || '').trim();
        if (!txt) return false;
        if (w.confidence < 30 && txt.length <= 2) return false;
        if (/^[|_\-+=~`]+$/.test(txt)) return false;
        return true;
      })
      .map((w) => ({
        text: w.text.trim(),
        x0: w.bbox.x0,
        y0: w.bbox.y0,
        x1: w.bbox.x1,
        y1: w.bbox.y1,
        h: Math.max(4, w.bbox.y1 - w.bbox.y0),
      }))
      .sort((a, b) => (Math.abs(a.y0 - b.y0) > Math.min(a.h, b.h) * 0.6 ? a.y0 - b.y0 : a.x0 - b.x0));

    interface GroupedPhrase {
      text: string;
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      h: number;
    }

    const phrases: GroupedPhrase[] = [];
    for (const w of rawWords) {
      const prev = phrases[phrases.length - 1];
      const sameLine =
        prev && Math.abs((prev.y0 + prev.y1) / 2 - (w.y0 + w.y1) / 2) <= Math.max(prev.h, w.h) * 0.65;
      const horizontalGap = prev ? w.x0 - prev.x1 : Infinity;
      const maxSpaceGap = prev ? Math.max(prev.h, w.h) * 1.45 : 0;

      if (prev && sameLine && horizontalGap >= -prev.h * 0.3 && horizontalGap <= maxSpaceGap) {
        prev.text = `${prev.text} ${w.text}`;
        prev.x1 = Math.max(prev.x1, w.x1);
        prev.y0 = Math.min(prev.y0, w.y0);
        prev.y1 = Math.max(prev.y1, w.y1);
        prev.h = Math.max(prev.h, w.h);
      } else {
        phrases.push({ ...w });
      }
    }

    const lines = phrases.map((ph) => {
      const normH = (ph.y1 - ph.y0) / colorCanvas.height;
      const realFontSizePt = Math.max(4.5, Math.min(36, Math.round(normH * baseVp.height * 0.82 * 10) / 10));
      const { bgColor, textColor } = sampleBoxColors(
        colorCtx,
        ph.x0,
        ph.y0,
        ph.x1,
        ph.y1,
        colorCanvas.width,
        colorCanvas.height
      );

      return {
        text: ph.text,
        x: Math.max(0, ph.x0 / colorCanvas.width),
        y: Math.max(0, ph.y0 / colorCanvas.height),
        width: Math.min(1, Math.max(0.012, (ph.x1 - ph.x0) / colorCanvas.width)),
        height: Math.min(0.25, Math.max(0.008, normH)),
        fontSizePt: realFontSizePt,
        bgColor,
        textColor,
      };
    });

    onProgress?.(100, `OCR completado (${lines.length} bloques listos sin alterar el diseño).`);
    return {
      pageIndex,
      text: ret.data.text,
      confidence: Math.round(ret.data.confidence || 0),
      engineLabel: preset.label,
      lines,
    };
  } finally {
    await worker.terminate();
  }
}
