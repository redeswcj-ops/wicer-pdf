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
import { createWorker } from 'tesseract.js';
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

export interface OcrPageResult {
  pageIndex: number;
  text: string;
  confidence: number;
  lines: Array<{
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
}

export async function runLocalOcrOnPdfPage(
  pdfBytes: Uint8Array,
  pageIndex: number,
  lang: 'spa' | 'eng' | 'spa+eng',
  onProgress?: (pct: number, status: string) => void
): Promise<OcrPageResult> {
  onProgress?.(5, 'Renderizando página en alta resolución...');
  const proxy = await loadPdfProxy(pdfBytes);
  const page = await proxy.getPage(pageIndex + 1);
  const vp = page.getViewport({ scale: 2.0 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(vp.width);
  canvas.height = Math.floor(vp.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;

  onProgress?.(15, 'Iniciando motor WebAssembly Tesseract OCR...');
  const worker = await createWorker(lang, 1, {
    logger: (m) => {
      if (typeof m.progress === 'number') {
        onProgress?.(Math.min(98, Math.round(15 + m.progress * 83)), m.status || 'Reconociendo texto...');
      }
    },
  });

  try {
    const ret = await worker.recognize(canvas);
    const lines = (ret.data.lines || []).map((ln) => ({
      text: ln.text.trim(),
      x: ln.bbox.x0 / canvas.width,
      y: ln.bbox.y0 / canvas.height,
      width: (ln.bbox.x1 - ln.bbox.x0) / canvas.width,
      height: (ln.bbox.y1 - ln.bbox.y0) / canvas.height,
    }));
    onProgress?.(100, 'OCR completado.');
    return {
      pageIndex,
      text: ret.data.text,
      confidence: Math.round(ret.data.confidence || 0),
      lines: lines.filter((l) => l.text.length > 0),
    };
  } finally {
    await worker.terminate();
  }
}
