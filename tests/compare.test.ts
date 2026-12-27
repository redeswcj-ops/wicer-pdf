import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { alignPages } from '../src/services/alignPages';
import { isRenumbered } from '../src/services/pageNumbers';
import { comparePdfs, currentVersion, linesMissingIn } from '../src/services/comparePdfs';
import type { DocumentTab } from '../src/types/pdf';
import { editBlock, makePdf, makeTab, redactionOver } from './helpers';

// Una figura y no texto: en Node pdf.js no pinta las letras.
async function tallPdf(boxWidth: number) {
  const doc = await PDFDocument.create();
  doc.addPage([400, 1200]).drawRectangle({ x: 50, y: 60, width: boxWidth, height: 40 });
  return doc.save();
}

describe('comparar documentos', () => {
  it('no ve diferencias entre un documento sin tocar y su archivo', async () => {
    const pdf = await makePdf([['Precio: 100 EUR'], ['Anexo']]);
    const reports = await comparePdfs(await currentVersion(await makeTab(pdf)), { bytes: pdf });
    expect(reports.map((r) => [r.changed, r.changedPixelRatioPct])).toEqual([[false, 0], [false, 0]]);
  });

  it('tiene en cuenta las ediciones sin exportar', async () => {
    const pdf = await makePdf([['Precio: 100 EUR', 'Plazo: 30 dias']]);
    const tab = editBlock(await makeTab(pdf), 'Precio', 'Precio: 900 EUR');
    const [r] = await comparePdfs(await currentVersion(tab), { bytes: pdf });
    expect(r.changed).toBe(true);
    expect(r.removedLines).toEqual(['Precio: 900 EUR']);
    expect(r.addedLines).toEqual(['Precio: 100 EUR']);
  });

  it('una censura solo cambia la línea tapada, no toda la página', async () => {
    const pdf = await makePdf([['Secreto 123', 'Plazo: 30 dias']]);
    const base = await makeTab(pdf);
    const tab: DocumentTab = { ...base, objects: [redactionOver(base, 'Secreto')] };
    const [r] = await comparePdfs(await currentVersion(tab), { bytes: pdf });
    expect(r.addedLines).toEqual(['Secreto 123']);
    expect(r.removedLines.join()).not.toContain('Plazo');
  });

  it('no recorta las páginas altas', async () => {
    const [r] = await comparePdfs({ bytes: await tallPdf(50) }, { bytes: await tallPdf(150) });
    expect(r.changedPixelRatioPct).toBeGreaterThan(0);
  });

  it('cuenta las líneas repetidas', () => {
    expect(linesMissingIn(['Cuota', 'Cuota', 'Fin'], ['Cuota', 'Fin'])).toEqual(['Cuota']);
    expect(linesMissingIn(['Cuota', 'Fin'], ['Cuota', 'Cuota', 'Fin'])).toEqual([]);
  });

  it('marca una página en blanco añadida', async () => {
    const reports = await comparePdfs({ bytes: await makePdf([['Uno']]) }, { bytes: await makePdf([['Uno'], []]) });
    expect(reports[1]).toMatchObject({ changed: true, pageB: 2, changedPixelRatioPct: 0 });
    expect(reports[1].pageA).toBeUndefined();
  });

  const contract = [
    ['Contrato de servicios', 'Precio mensual 1200 EUR'],
    ['Anexo primero', 'Plazo de entrega treinta dias'],
    ['Firmas', 'Madrid, a uno de enero'],
  ];
  const summary = async (a: string[][], b: string[][]) =>
    (await comparePdfs({ bytes: await makePdf(a) }, { bytes: await makePdf(b) })).map((r) => [r.pageA, r.pageB, r.changed]);

  it('reconoce una página insertada en medio', async () => {
    const extra = ['Penalizaciones nuevas', 'Permanencia minima obligatoria'];
    expect(await summary(contract, [contract[0], extra, contract[1], contract[2]])).toEqual([
      [1, 1, false],
      [undefined, 2, true],
      [2, 3, false],
      [3, 4, false],
    ]);
  });

  it('reconoce una página quitada y un cambio en otra que se ha movido', async () => {
    expect(await summary(contract, [contract[1], ['Firmas', 'Madrid, a dos de enero']])).toEqual([
      [1, undefined, true],
      [2, 1, false],
      [3, 2, true],
    ]);
  });

  it('una página reescrita sigue siendo la misma', async () => {
    expect(await summary(contract, [contract[0], ['Texto totalmente distinto'], contract[2]])).toEqual([
      [1, 1, false],
      [2, 2, true],
      [3, 3, false],
    ]);
  });

  it('no cuenta como cambio el número de página, pero sí lo demás', () => {
    const foot = (text: string, y = 0.95) => ({ text, box: { x: 0.4, y, width: 0.2, height: 0.02 } });
    const one = { page: 1, total: 1 };
    expect(isRenumbered(foot('Página 3 de 5'), foot('Página 4 de 6'), one)).toBe(true);
    expect(isRenumbered(foot('- 3 -'), foot('- 4 -'), one)).toBe(true);
    expect(isRenumbered(foot('Contrato 12 · Pág. 3'), foot('Contrato 12 · Pág. 4'), one)).toBe(true);
    // Otro salto, otro texto o un número en medio de la página son cambios de verdad.
    expect(isRenumbered(foot('Página 3 de 5'), foot('Página 9 de 6'), one)).toBe(false);
    expect(isRenumbered(foot('Contrato 12 · Pág. 3'), foot('Contrato 13 · Pág. 4'), one)).toBe(false);
    expect(isRenumbered(foot('3', 0.5), foot('4', 0.5), one)).toBe(false);
    expect(isRenumbered(foot('Total 3 EUR'), foot('Total 4 EUR'), one)).toBe(false);
  });

  it('una página insertada no marca las demás por su pie numerado', async () => {
    const numbered = async (pages: string[]) => {
      const doc = await PDFDocument.create();
      pages.forEach((text, i) => {
        const page = doc.addPage([400, 600]);
        page.drawText(text, { x: 40, y: 500, size: 12 });
        page.drawText(`Pagina ${i + 1} de ${pages.length}`, { x: 160, y: 20, size: 9 });
      });
      return { bytes: await doc.save() };
    };
    const [a, b, c] = ['Contrato de alquiler', 'Plazo de entrega: 30 dias', 'Firmas en Madrid'];
    const reports = await comparePdfs(await numbered([a, b, c]), await numbered([a, 'Hoja con penalizaciones', b, 'Firmas en Toledo']));
    expect(reports.map((r) => [r.pageA, r.pageB, r.changed])).toEqual([
      [1, 1, false],
      [undefined, 2, true],
      [2, 3, false],
      [3, 4, true],
    ]);
    expect(reports[3]).toMatchObject({ addedLines: ['Firmas en Toledo'], removedLines: ['Firmas en Madrid'], renumbered: true });
  });

  it('empareja páginas escaneadas por su imagen', async () => {
    const scan = async (tops: number[]) => {
      const doc = await PDFDocument.create();
      for (const y of tops) doc.addPage([400, 600]).drawRectangle({ x: 50, y, width: 300, height: 80 });
      return { bytes: await doc.save() };
    };
    const reports = await comparePdfs(await scan([450, 100]), await scan([450, 280, 100]));
    expect(reports.map((r) => [r.pageA, r.pageB, r.changed])).toEqual([
      [1, 1, false],
      [undefined, 2, true],
      [2, 3, false],
    ]);
  });

  it('empareja documentos largos en poco tiempo', () => {
    const t0 = performance.now();
    const pairs = alignPages(1000, 1001, (a, b) => (b === (a < 500 ? a : a + 1) ? 0.9 : 0.4));
    expect(pairs.filter((p) => p.a === undefined)).toEqual([{ b: 500 }]);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});
