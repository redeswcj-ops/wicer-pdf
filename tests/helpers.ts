import { PDFDocument, PDFPage, StandardFonts } from 'pdf-lib';
import { extractAllNativeTextBlocks, loadPdfProxy } from '../src/services/pdfEngine';
import { snapshotOf } from '../src/services/tabHistory';
import { DocumentTab, PdfOverlayObject } from '../src/types/pdf';

export async function makePdf(pages: string[][], each?: (page: PDFPage, i: number) => void): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  pages.forEach((lines, i) => {
    const page = doc.addPage([400, 600]);
    lines.forEach((t, k) => page.drawText(t, { x: 50, y: 500 - k * 40, size: 11, font }));
    each?.(page, i);
  });
  return doc.save();
}

export async function makeTab(pdfBytes: Uint8Array, extra: Partial<DocumentTab> = {}): Promise<DocumentTab> {
  const proxy = await loadPdfProxy(pdfBytes);
  const nativeTextBlocks = await extractAllNativeTextBlocks(proxy);
  const pageCount = proxy.numPages;
  await proxy.destroy();
  const tab = {
    id: 't',
    name: 'prueba.pdf',
    pdfBytes,
    pageCount,
    currentPage: 0,
    nativeTextBlocks,
    objects: [],
    bookmarks: [],
    extractedTables: [],
    metadata: { title: '', author: '', subject: '', keywords: '' },
    watermark: { enabled: false },
    headerFooter: { enabled: false },
    bates: { enabled: false },
    history: [],
    historyIndex: 0,
    ...extra,
  } as unknown as DocumentTab;
  return { ...tab, history: [snapshotOf(tab, 'Documento abierto')] };
}

export async function pageTexts(bytes: Uint8Array, password?: string): Promise<string[]> {
  const proxy = await loadPdfProxy(bytes, password);
  const out: string[] = [];
  for (let p = 1; p <= proxy.numPages; p++) {
    const content = await (await proxy.getPage(p)).getTextContent();
    out.push(content.items.map((i) => ('str' in i ? i.str : '')).join(' '));
  }
  await proxy.destroy();
  return out;
}

export function redactionOver(tab: DocumentTab, text: string, extra: Partial<PdfOverlayObject> = {}): PdfOverlayObject {
  const b = tab.nativeTextBlocks.find((n) => n.originalText.includes(text))!;
  const { pageIndex, x, y, width, height } = b;
  return {
    id: 'r', kind: 'redaction', redactionApplied: true, pageIndex, x, y, width, height, color: '#000000', ...extra,
  } as PdfOverlayObject;
}

export const editBlock = (tab: DocumentTab, from: string, to: string): DocumentTab => ({
  ...tab,
  nativeTextBlocks: tab.nativeTextBlocks.map((b) =>
    b.originalText.includes(from) ? { ...b, currentText: to, isModified: true } : b
  ),
});
