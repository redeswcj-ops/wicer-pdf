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
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { PSM, createWorker } from 'tesseract.js';
import { DocumentTab, ExtractedTable } from '../types/pdf';
import { loadPdfProxy, renderPdfPageToDataUrl } from './pdfEngine';
import { sanitizeWinAnsi } from './demoPdfGenerator';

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

export async function exportTabToWordDocx(tab: DocumentTab): Promise<Blob> {
  const children: Array<Paragraph | DocxTable> = [];

  for (let p = 0; p < tab.pageCount; p++) {
    const pageBlocks = tab.nativeTextBlocks
      .filter((b) => b.pageIndex === p && !b.isDeleted && b.currentText.trim())
      .sort((a, b) => (Math.abs(a.y - b.y) > 0.008 ? a.y - b.y : a.x - b.x));

    const pageTables = tab.extractedTables.filter((t) => t.pageIndex === p);

    for (const blk of pageBlocks) {
      const isHeading = blk.fontSizePt >= 12.2 || blk.bold;
      children.push(
        new Paragraph({
          heading: blk.fontSizePt >= 14 ? HeadingLevel.HEADING_1 : isHeading ? HeadingLevel.HEADING_2 : undefined,
          spacing: { after: 120 },
          children: [
            new TextRun({
              text: blk.currentText,
              bold: blk.bold,
              italics: blk.italic,
              size: Math.round(blk.fontSizePt * 2),
            }),
          ],
        })
      );
    }

    // Append structured Word tables for this page
    for (const tbl of pageTables) {
      const allRows = [tbl.headers, ...tbl.rows];
      children.push(
        new Paragraph({
          spacing: { before: 180, after: 80 },
          children: [new TextRun({ text: tbl.title, bold: true, size: 22 })],
        })
      );
      children.push(
        new DocxTable({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: allRows.map(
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
        })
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

export function exportTablesToExcelXlsx(tab: DocumentTab, customTables?: ExtractedTable[]): Blob {
  const wb = XLSX.utils.book_new();
  const tables = customTables && customTables.length > 0 ? customTables : tab.extractedTables;

  if (tables.length > 0) {
    tables.forEach((tbl, idx) => {
      const aoa = [tbl.headers, ...tbl.rows];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      const sheetName = (tbl.title || `Tabla_${idx + 1}`).replace(/[\\/?*[\]:]/g, '').slice(0, 28);
      XLSX.utils.book_append_sheet(wb, ws, sheetName || `Tabla_${idx + 1}`);
    });
  }

  // Also add full structured text inventory sheet
  const textRows: string[][] = [['Pagina', 'Posicion_Y', 'Tamano_Pt', 'Texto']];
  tab.nativeTextBlocks
    .filter((b) => !b.isDeleted && b.currentText.trim())
    .forEach((b) => {
      textRows.push([String(b.pageIndex + 1), b.y.toFixed(3), String(b.fontSizePt), b.currentText]);
    });
  const wsText = XLSX.utils.aoa_to_sheet(textRows);
  XLSX.utils.book_append_sheet(wb, wsText, 'Contenido_PDF');

  const outBuf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([outBuf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function exportTabToMarkdown(tab: DocumentTab): string {
  const lines: string[] = [`# ${tab.metadata.title || tab.name}`, ''];
  for (let p = 0; p < tab.pageCount; p++) {
    lines.push(`## Página ${p + 1}`, '');
    const blocks = tab.nativeTextBlocks
      .filter((b) => b.pageIndex === p && !b.isDeleted && b.currentText.trim())
      .sort((a, b) => (Math.abs(a.y - b.y) > 0.008 ? a.y - b.y : a.x - b.x));

    for (const b of blocks) {
      if (b.fontSizePt >= 13) {
        lines.push(`### ${b.currentText}`, '');
      } else if (b.bold) {
        lines.push(`**${b.currentText}**  `);
      } else {
        lines.push(b.currentText);
      }
    }
    lines.push('');

    const pageTables = tab.extractedTables.filter((t) => t.pageIndex === p);
    for (const tbl of pageTables) {
      lines.push(`#### ${tbl.title}`);
      lines.push(`| ${tbl.headers.join(' | ')} |`);
      lines.push(`| ${tbl.headers.map(() => '---').join(' | ')} |`);
      for (const r of tbl.rows) {
        lines.push(`| ${r.join(' | ')} |`);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}

export function exportTabToHtml(tab: DocumentTab): string {
  const md = exportTabToMarkdown(tab);
  const escaped = md
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .split('\n')
    .map((line) => {
      if (line.startsWith('### ')) return `<h3>${line.slice(4)}</h3>`;
      if (line.startsWith('## ')) return `<h2>${line.slice(3)}</h2>`;
      if (line.startsWith('# ')) return `<h1>${line.slice(2)}</h1>`;
      if (!line.trim()) return '<br/>';
      return `<p>${line}</p>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>${tab.metadata.title || tab.name}</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 860px; margin: 2rem auto; padding: 0 1.5rem; line-height: 1.6; color: #1e293b; }
  h1, h2, h3 { color: #0f172a; }
  h2 { border-bottom: 1px solid #e2e8f0; padding-bottom: 0.35rem; margin-top: 2rem; }
</style>
</head>
<body>
${escaped}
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
    const buf = new Uint8Array(await file.arrayBuffer());
    const isPng = file.type.includes('png') || file.name.toLowerCase().endsWith('.png');
    const embedded = isPng ? await pdfDoc.embedPng(buf) : await pdfDoc.embedJpg(buf);
    const { width, height } = embedded.scale(1);
    const page = pdfDoc.addPage([width, height]);
    page.drawImage(embedded, { x: 0, y: 0, width, height });
  }
  return await pdfDoc.save();
}

export async function createPdfFromMarkdownText(title: string, content: string): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(sanitizeWinAnsi(title));
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  let page = pdfDoc.addPage([595.28, 841.89]);
  let y = 790;

  const rawLines = content.split(/\r?\n/);
  for (const raw of rawLines) {
    if (y < 55) {
      page = pdfDoc.addPage([595.28, 841.89]);
      y = 790;
    }
    const isH1 = raw.startsWith('# ');
    const isH2 = raw.startsWith('## ');
    const clean = sanitizeWinAnsi(raw.replace(/^#{1,3}\s+/, ''));
    const fSize = isH1 ? 16 : isH2 ? 13 : 10.5;
    if (clean.trim()) {
      page.drawText(clean.slice(0, 95), {
        x: 45,
        y,
        size: fSize,
        font: isH1 || isH2 ? bold : font,
        color: rgb(0.12, 0.16, 0.24),
      });
    }
    y -= fSize * 1.65;
  }

  return await pdfDoc.save();
}

export type OcrQualityMode = 'fast' | 'balanced' | 'ultra' | 'ai-vision';
export type OcrLayoutMode = 'auto' | 'table-form';

export interface OcrRunOptions {
  lang: 'spa' | 'eng' | 'spa+eng';
  quality: OcrQualityMode;
  layoutMode?: OcrLayoutMode;
  geminiApiKey?: string;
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

async function runGeminiVisionOcr(
  colorCanvas: HTMLCanvasElement,
  pageIndex: number,
  baseHeightPt: number,
  apiKey: string,
  onProgress?: (pct: number, status: string) => void
): Promise<OcrPageResult> {
  if (!apiKey.trim()) {
    throw new Error('Introduce tu API Key de Google Gemini para usar el modo IA Visión.');
  }
  onProgress?.(25, 'Enviando imagen de alta resolución a Gemini Vision...');
  const jpegDataUrl = colorCanvas.toDataURL('image/jpeg', 0.92);
  const b64 = jpegDataUrl.split(',')[1];
  const colorCtx = colorCanvas.getContext('2d', { willReadFrequently: true })!;

  const prompt = `Extrae TODOS los textos, cifras, nombres y celdas visibles en esta página de documento PDF.
Devuelve ÚNICAMENTE un JSON válido con el formato:
{"items":[{"text":"texto exacto","box_2d":[ymin,xmin,ymax,xmax]}]}
donde box_2d son coordenadas normalizadas de 0 a 1000. Mantén cada celda de tabla como un item separado sin mezclar columnas.`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
      apiKey.trim()
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              { inline_data: { mime_type: 'image/jpeg', data: b64 } },
            ],
          },
        ],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`Error de Gemini Vision API (HTTP ${res.status}). Verifica tu API Key.`);
  }

  onProgress?.(85, 'Mapeando coordenadas exactas y colores de fondo...');
  const data = await res.json();
  const rawJsonText: string = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{"items":[]}';
  const parsed = JSON.parse(rawJsonText) as { items?: Array<{ text: string; box_2d: [number, number, number, number] }> };
  const items = parsed.items || [];

  const lines = items
    .filter((it) => it.text?.trim() && Array.isArray(it.box_2d) && it.box_2d.length === 4)
    .map((it) => {
      const [ymin, xmin, ymax, xmax] = it.box_2d;
      const x = Math.max(0, Math.min(0.99, xmin / 1000));
      const y = Math.max(0, Math.min(0.99, ymin / 1000));
      const width = Math.max(0.012, Math.min(1 - x, (xmax - xmin) / 1000));
      const height = Math.max(0.008, Math.min(0.25, (ymax - ymin) / 1000));
      const { bgColor, textColor } = sampleBoxColors(
        colorCtx,
        x * colorCanvas.width,
        y * colorCanvas.height,
        (x + width) * colorCanvas.width,
        (y + height) * colorCanvas.height,
        colorCanvas.width,
        colorCanvas.height
      );
      return {
        text: it.text.trim(),
        x,
        y,
        width,
        height,
        fontSizePt: Math.max(4.5, Math.min(36, Math.round(height * baseHeightPt * 0.8 * 10) / 10)),
        bgColor,
        textColor,
      };
    });

  onProgress?.(100, `IA Visión completada (${lines.length} bloques precisos).`);
  return {
    pageIndex,
    text: lines.map((l) => l.text).join('\n'),
    confidence: 99,
    engineLabel: 'IA Visión (Gemini 2.5 Flash)',
    lines,
  };
}

export async function runLocalOcrOnPdfPage(
  pdfBytes: Uint8Array,
  pageIndex: number,
  options: OcrRunOptions,
  onProgress?: (pct: number, status: string) => void
): Promise<OcrPageResult> {
  const { lang, quality, layoutMode = 'table-form', geminiApiKey } = options;

  const qualityPresets: Record<
    Exclude<OcrQualityMode, 'ai-vision'>,
    { scale: number; dpi: string; langPath: string; label: string; enhance: boolean; strong: boolean }
  > = {
    fast: {
      scale: 2.2,
      dpi: '200',
      langPath: 'https://tessdata.projectnaptha.com/4.0.0_fast',
      label: 'Rápido (200 DPI · Fast)',
      enhance: false,
      strong: false,
    },
    balanced: {
      scale: 3.2,
      dpi: '300',
      langPath: 'https://tessdata.projectnaptha.com/4.0.0',
      label: 'Equilibrado (300 DPI · Estándar)',
      enhance: true,
      strong: false,
    },
    ultra: {
      scale: 4.2,
      dpi: '420',
      langPath: 'https://tessdata.projectnaptha.com/4.0.0_best',
      label: 'Ultra Precisión (420 DPI · LSTM Best)',
      enhance: true,
      strong: true,
    },
  };

  const proxy = await loadPdfProxy(pdfBytes);
  const page = await proxy.getPage(pageIndex + 1);
  const baseVp = page.getViewport({ scale: 1 });

  if (quality === 'ai-vision') {
    onProgress?.(10, 'Renderizando página a alta resolución para IA Visión...');
    const vp = page.getViewport({ scale: 2.6 });
    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = Math.floor(vp.width);
    colorCanvas.height = Math.floor(vp.height);
    const ctx = colorCanvas.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, colorCanvas.width, colorCanvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    return await runGeminiVisionOcr(colorCanvas, pageIndex, baseVp.height, geminiApiKey || '', onProgress);
  }

  const preset = qualityPresets[quality];
  onProgress?.(6, `Renderizando página a ${preset.dpi} DPI (${preset.label})...`);

  const vp = page.getViewport({ scale: preset.scale });
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = Math.floor(vp.width);
  colorCanvas.height = Math.floor(vp.height);
  const colorCtx = colorCanvas.getContext('2d', { willReadFrequently: true })!;
  colorCtx.fillStyle = '#ffffff';
  colorCtx.fillRect(0, 0, colorCanvas.width, colorCanvas.height);
  await page.render({ canvasContext: colorCtx, viewport: vp }).promise;

  const ocrInputCanvas = preset.enhance ? createEnhancedOcrCanvas(colorCanvas, preset.strong) : colorCanvas;

  onProgress?.(
    18,
    quality === 'ultra'
      ? 'Cargando red neuronal completa tessdata_best (se guarda en caché tras la 1ª vez)...'
      : 'Iniciando motor OCR local...'
  );

  const worker = await createWorker(lang, 1, {
    langPath: preset.langPath,
    logger: (m) => {
      if (typeof m.progress === 'number') {
        onProgress?.(Math.min(96, Math.round(18 + m.progress * 78)), m.status || 'Reconociendo celdas y texto...');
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
