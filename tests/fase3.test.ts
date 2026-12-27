import { PDFDocument, PDFPage, StandardFonts, degrees, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  createPdfFromMarkdownText,
  exportTabToHtml,
  exportTabToMarkdown,
  exportTabToWordDocx,
} from '../src/services/conversionAndOcr';
import { isImageFile, jpegOrientation } from '../src/services/images';
import { addPageContent } from '../src/services/pageOps';
import { compileFinalPdf, detectTablesFromBlocks, loadPdfProxy } from '../src/services/pdfEngine';
import { appendTextPart, readTextPart } from '../src/services/progressiveText';
import { scanDocumentForPii } from '../src/services/securityAndPii';
import { goToStep, pushHistory, undoTab } from '../src/services/tabHistory';
import { NativeTextBlock } from '../src/types/pdf';
import { editBlock, makePdf, makeTab, pageTexts } from './helpers';

const words = (s: string) => s.split(/\s+/).filter(Boolean);
const times = (s: string, what: string) => s.split(what).length - 1;

describe('A1: posición en páginas giradas y recortadas', () => {
  const crop = (p: PDFPage) => p.setCropBox(30, 380, 300, 180);
  it.each([
    [0, false], [90, false], [180, false], [270, false],
    [0, true], [90, true], [180, true], [270, true],
  ] as const)('giro %i°, recortada: %s', async (turn, cropped) => {
    const pdf = await makePdf([['Original', 'Vecino']], (p) => {
      if (cropped) crop(p);
      if (turn) p.setRotation(degrees(turn));
    });
    const tab = editBlock(await makeTab(pdf), 'Original', 'Orizinal');
    const want = tab.nativeTextBlocks.find((b) => b.currentText === 'Orizinal')!;
    const { bytes, unresolvedPages } = await compileFinalPdf(tab);
    expect(unresolvedPages).toEqual([]);
    const got = (await makeTab(bytes)).nativeTextBlocks.find((b) => b.originalText === 'Orizinal')!;
    expect(got.rotation ?? 0).toBe(want.rotation ?? 0);
    for (const k of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(got[k] - want[k])).toBeLessThan(0.012);
  });
});

describe('Aspecto del texto', () => {
  it.each([
    [StandardFonts.TimesRomanBoldItalic, 'serif', true, true],
    [StandardFonts.CourierBold, 'mono', true, false],
    [StandardFonts.HelveticaOblique, 'sans', false, true],
  ] as const)('%s se reconoce y se conserva al editar', async (name, fontFamily, bold, italic) => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(name);
    doc.addPage([400, 600]).drawText('Precio', { x: 50, y: 500, size: 14, font, color: rgb(0.8, 0, 0.2) });
    const look = { fontFamily, bold, italic, color: '#cc0033' };
    const tab = editBlock(await makeTab(await doc.save()), 'Precio', 'Coste 5 €');
    expect(tab.nativeTextBlocks[0]).toMatchObject(look);
    const again = await makeTab((await compileFinalPdf(tab)).bytes);
    expect(again.nativeTextBlocks[0]).toMatchObject({ ...look, originalText: 'Coste 5 €' });
  });
});

async function tableTab() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([400, 600]);
  const put = (t: string, x: number, y: number) => page.drawText(t, { x, y, size: 11, font });
  put('Antes de la tabla', 50, 550);
  [['Concepto', 'Unidades', 'Importe'], ['Tornillos', '12', '30'], ['Tuercas', '15', '45'], ['Clavos', '18', '60']]
    .forEach((row, r) => row.forEach((t, c) => put(t, 50 + c * 110, 480 - r * 20)));
  put('Despues de la tabla', 50, 300);
  const tab = await makeTab(await doc.save());
  return { ...tab, extractedTables: detectTablesFromBlocks(tab.nativeTextBlocks, 1) };
}

describe('Conversiones', () => {
  it('las tablas salen una sola vez y en su sitio', async () => {
    const tab = await tableTab();
    expect(tab.extractedTables).toHaveLength(1);
    const zip = await JSZip.loadAsync(await (await exportTabToWordDocx(tab)).arrayBuffer());
    const word = await zip.file('word/document.xml')!.async('string');
    expect(word).toContain('<w:tbl>');
    for (const out of [word, exportTabToMarkdown(tab), exportTabToHtml(tab)]) {
      expect(times(out, 'Tornillos')).toBe(1);
      expect(out.indexOf('Antes de la tabla')).toBeLessThan(out.indexOf('Tornillos'));
      expect(out.indexOf('Tornillos')).toBeLessThan(out.indexOf('Despues de la tabla'));
    }
  });

  it('unir documentos no confunde los textos de sus tablas', async () => {
    const tab = await tableTab();
    const { nativeTextBlocks, extractedTables } = tab;
    const second = {
      nativeTextBlocks: nativeTextBlocks.map((b) => ({ ...b, pageIndex: 1 })),
      extractedTables: extractedTables.map((t) => ({ ...t, pageIndex: 1 })),
      objects: [], bookmarks: [],
    };
    const joined = addPageContent({ ...tab, pageCount: 2 }, second);
    expect(new Set(joined.nativeTextBlocks.map((b) => b.id)).size).toBe(nativeTextBlocks.length * 2);
    expect(times(exportTabToMarkdown(joined), 'Tornillos')).toBe(2);
  });

  it('un Markdown largo no pierde ni una palabra', async () => {
    const line = Array.from({ length: 400 }, (_, i) => `palabra${i}`).join(' ');
    const long = 'x'.repeat(300);
    const pdf = await createPdfFromMarkdownText('Informe', `# Título\n\n${line}\n\n- ${line}\n\n${long}\n\nCuesta 5 €`);
    const text = (await pageTexts(pdf)).join(' ');
    const seen = words(text);
    for (const w of words(line)) expect(seen.filter((s) => s === w)).toHaveLength(2);
    expect(times(text, 'x')).toBe(300);
    expect(text).toContain('5 €');
    const proxy = await loadPdfProxy(pdf);
    expect(proxy.numPages).toBeGreaterThan(1);
    const [, , pageWidth] = (await proxy.getPage(1)).view;
    const tab = await makeTab(pdf);
    for (const b of tab.nativeTextBlocks) expect((b.x + b.width) * pageWidth).toBeLessThan(pageWidth - 20);
  });
});

describe('Imágenes e importes', () => {
  it('reconoce HEIC y WebP aunque lleguen sin tipo', () => {
    for (const n of ['foto.HEIC', 'a.webp']) expect(isImageFile(new File([], n))).toBe(true);
    expect(isImageFile(new File([], 'a.pdf'))).toBe(false);
  });

  it('lee el giro de la cámara', () => {
    const exif = [0xff, 0xd8, 0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0,
      0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
    expect(jpegOrientation(new Uint8Array(exif))).toBe(6);
    expect(jpegOrientation(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 0, 0, 0, 0, 0, 0, 0]))).toBe(1);
  });

  it.each(['100 €', '1.250,50 €', '€ 30', '45 euros', '1 200 EUR', '$99.95'])('detecta el importe %s', (amount) => {
    const block = { id: 'a', pageIndex: 0, currentText: `Total ${amount} fin`, x: 0, y: 0, width: 1, height: 0.1 };
    const found = scanDocumentForPii([block as NativeTextBlock], ['IMPORTE']);
    expect(found.map((f) => f.matchedValue.trim())).toEqual([amount]);
  });
});

describe('Documentos largos por partes', () => {
  async function partial() {
    const full = await makePdf(Array.from({ length: 5 }, (_, i) => [`Pagina ${i}`]));
    const proxy = await loadPdfProxy(full);
    const first = await readTextPart(proxy, 0, 2);
    return { proxy, tab: await makeTab(full, { ...first, textPendingFrom: 2 }) };
  }

  it('leer por partes da lo mismo que de una vez', async () => {
    const { proxy, tab } = await partial();
    const mid = appendTextPart(tab, await readTextPart(proxy, 2, 4), 4);
    expect(mid.textPendingFrom).toBe(4);
    const end = appendTextPart(mid, await readTextPart(proxy, 4, 5), 5);
    expect(end.textPendingFrom).toBeUndefined();
    expect(end.nativeTextBlocks).toEqual((await readTextPart(proxy, 0, 5)).nativeTextBlocks);
  });

  it('no cuenta como cambio y Deshacer conserva lo leído después', async () => {
    const { proxy, tab } = await partial();
    const part = await readTextPart(proxy, 2, 5);
    expect(undoTab(appendTextPart(tab, part, 5))).toBeNull();

    const edited = pushHistory(tab, editBlock(tab, 'Pagina 0', 'Cambiada'), 'Editar');
    const read = appendTextPart(edited, part, 5);
    expect(read.nativeTextBlocks).toHaveLength(5);
    const back = undoTab(read)!.tab;
    expect(back.nativeTextBlocks.map((b) => b.currentText)).toEqual([0, 1, 2, 3, 4].map((i) => `Pagina ${i}`));
    expect(goToStep(back, 1)!.tab.nativeTextBlocks[0].currentText).toBe('Cambiada');
  });
});
