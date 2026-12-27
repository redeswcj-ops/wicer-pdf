import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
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
    expect(reports[1]).toMatchObject({ changed: true, onlyIn: 'second', changedPixelRatioPct: 0 });
  });
});
