import { PDFDocument, PDFName, StandardFonts, degrees } from 'pdf-lib';
import { createCanvas } from '@napi-rs/canvas';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  exportTabToHtml,
  exportTabToMarkdown,
  exportTabToWordDocx,
  exportTablesToExcelXlsx,
} from '../src/services/conversionAndOcr';
import { encryptStandardPasswordPdf } from '../src/services/encryptionEngine';
import { mapAfterDelete, mapAfterReorder, relocatePages, rotatePageContent } from '../src/services/pageOps';
import { WrongPasswordError, decryptPdfBytes } from '../src/services/pdfDecrypt';
import { compileFinalPdf, deletePdfPages, rotatePdfPages, loadPdfProxy, reorderPdfPages } from '../src/services/pdfEngine';
import { redactTabContent } from '../src/services/redaction';
import { pushHistory, redoTab, undoTab } from '../src/services/tabHistory';
import { unlockPdf } from '../src/services/unlockPdf';
import { editBlock, makePdf, makeTab, pageTexts, redactionOver } from './helpers';

const cfg = {
  mode: 'standard-pdf' as const,
  userPassword: 'clave ñ',
  ownerPassword: 'dueño',
  allowPrinting: true,
  allowCopying: false,
  allowModifying: false,
  allowAnnotating: true,
  allowFillingForms: true,
};

describe('C1–C3: operaciones de página', () => {
  it('borrar una página conserva ediciones, recoloca objetos y se puede deshacer', async () => {
    const tab = editBlock(await makeTab(await makePdf([['Uno'], ['Dos'], ['Tres']])), 'Uno', 'Corregido');
    tab.objects = [redactionOver(tab, 'Tres', { redactionApplied: false })];
    tab.bookmarks = [{ id: 'b', title: 'Tres', pageIndex: 2, level: 0 }] as typeof tab.bookmarks;
    const after = {
      ...relocatePages(tab, mapAfterDelete([1])),
      pdfBytes: await deletePdfPages(tab.pdfBytes, [1]),
      pageCount: 2,
    };
    expect(after.objects[0].pageIndex).toBe(1);
    expect(after.bookmarks[0].pageIndex).toBe(1);
    const out = (await compileFinalPdf(after)).bytes;
    expect(await pageTexts(out)).toEqual(['Corregido', 'Tres']);

    const undone = undoTab(pushHistory(tab, after, 'Borrar'))!;
    expect(undone.tab.pageCount).toBe(3);
    expect((await pageTexts(undone.tab.pdfBytes))[1]).toBe('Dos');
    expect(redoTab(undone.tab)!.tab.pageCount).toBe(2);
  });

  it('reordenar mueve la edición con su página', async () => {
    const tab = editBlock(await makeTab(await makePdf([['Uno'], ['Dos']])), 'Uno', 'Corregido');
    const moved = {
      ...relocatePages(tab, mapAfterReorder([1, 0])),
      pdfBytes: await reorderPdfPages(tab.pdfBytes, [1, 0]),
    };
    expect(await pageTexts((await compileFinalPdf(moved)).bytes)).toEqual(['Dos', 'Corregido']);
  });

  it.each([90, 180, 270] as const)('girar %i° mantiene la edición sobre su texto', async (delta) => {
    const tab = editBlock(await makeTab(await makePdf([['Original', 'Vecino']])), 'Original', 'Corregido');
    const turned = {
      ...rotatePageContent(tab, [0], delta),
      pdfBytes: await rotatePdfPages(tab.pdfBytes, [0], delta),
    };
    const { bytes, unresolvedPages } = await compileFinalPdf(turned);
    expect(unresolvedPages).toEqual([]);
    expect((await pageTexts(bytes))[0].split(/\s+/).sort()).toEqual(['Corregido', 'Vecino']);
    // La posición releída debe coincidir con la de la edición.
    const again = (await makeTab(bytes)).nativeTextBlocks.find((b) => b.originalText === 'Corregido')!;
    const want = turned.nativeTextBlocks.find((b) => b.currentText === 'Corregido')!;
    expect(again.rotation ?? 0).toBe(want.rotation ?? 0);
    const centre = (v: number, s: number) => v + s / 2;
    expect(Math.abs(centre(again.x, again.width) - centre(want.x, want.width))).toBeLessThan(0.05);
    expect(Math.abs(centre(again.y, again.height) - centre(want.y, want.height))).toBeLessThan(0.05);
  });
});

describe('C4 y C7: contraseñas', () => {
  it('cifra con AES-256 y se abre, edita y exporta', async () => {
    const plain = await makePdf([['Secreto']]);
    const locked = await encryptStandardPasswordPdf(plain, cfg);
    const raw = Buffer.from(locked).toString('latin1');
    expect(raw).toMatch(/\/CFM\s*\/AESV3/);
    expect(raw).toMatch(/\/R 6/);
    expect(await pageTexts(locked, cfg.userPassword)).toEqual(['Secreto']);
    await expect(pageTexts(locked, 'mal')).rejects.toThrow();
    await expect(decryptPdfBytes(locked, 'mal')).rejects.toBeInstanceOf(WrongPasswordError);

    const answers = ['mal', cfg.userPassword];
    const opened = await unlockPdf('a.pdf', locked, () => answers.shift() ?? null);
    expect(opened.isProtected).toBe(true);
    const tab = editBlock(await makeTab(opened.bytes), 'Secreto', 'Cambiado');
    expect(await pageTexts((await compileFinalPdf(tab)).bytes)).toEqual(['Cambiado']);
  });

  it.each(['RC4', 'AES-256'] as const)('abre archivos %s también con la clave de propietario', async (algorithm) => {
    const { encryptPDF } = await import('@pdfsmaller/pdf-encrypt');
    const locked = await encryptPDF(await makePdf([['Hola']]), 'u', { ownerPassword: 'o', algorithm });
    for (const pw of ['u', 'o']) expect(await pageTexts(await decryptPdfBytes(new Uint8Array(locked), pw))).toEqual(['Hola']);
  });

  it('cancelar la contraseña da un error visible', async () => {
    const locked = await encryptStandardPasswordPdf(await makePdf([['x']]), cfg);
    await expect(unlockPdf('a.pdf', locked, () => null)).rejects.toThrow(/No se ha abierto/);
  });
});

describe('C5: censura en todos los formatos', () => {
  const DNI = '12345678Z';
  const build = async (extra = {}) => {
    const tab = await makeTab(await makePdf([[`DNI ${DNI}`, 'Texto visible']]));
    tab.objects = [redactionOver(tab, DNI, extra)];
    tab.extractedTables = [{ id: 't', pageIndex: 0, title: 'Tabla', headers: ['DNI'], rows: [[DNI, 'Visible']] }];
    tab.bookmarks = [{ id: 'b', title: `DNI ${DNI}`, pageIndex: 0, level: 0 }] as typeof tab.bookmarks;
    tab.metadata.title = `DNI ${DNI}`;
    return tab;
  };

  it.each([{}, { visible: false }])('no aparece en Markdown, HTML, Word ni Excel (%o)', async (extra) => {
    const safe = redactTabContent(await build(extra));
    const unzip = async (b: Blob) => {
      const zip = await JSZip.loadAsync(await b.arrayBuffer());
      return (await Promise.all(Object.values(zip.files).map((f) => f.async('string')))).join('');
    };
    const outputs = [
      exportTabToMarkdown(safe),
      exportTabToHtml(safe),
      await unzip(await exportTabToWordDocx(safe)),
      await unzip(await exportTablesToExcelXlsx(safe)),
    ];
    for (const o of outputs) expect(o).not.toContain(DNI);
    expect(outputs[0]).toContain('Texto visible');
  });

  it('el PDF no conserva el dato y la zona queda negra', async () => {
    const tab = await build();
    const { bytes } = await compileFinalPdf(tab);
    expect((await pageTexts(bytes)).join('')).not.toContain(DNI);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getTitle()).not.toContain(DNI);
    const proxy = await loadPdfProxy(bytes);
    const page = await proxy.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const canvas = createCanvas(viewport.width, viewport.height);
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx as never, viewport }).promise;
    const r = tab.objects[0];
    const px = ctx.getImageData((r.x + r.width / 2) * viewport.width, (r.y + r.height / 2) * viewport.height, 1, 1).data;
    expect([...px.slice(0, 3)]).toEqual([0, 0, 0]);
    await proxy.destroy();
  });
});

describe('C6: el texto sustituido desaparece', () => {
  const expectReplaced = async (bytes: Uint8Array, from = 'Precio 100', to = 'Precio 250') => {
    const { bytes: out, unresolvedPages } = await compileFinalPdf(editBlock(await makeTab(bytes), from, to));
    expect(unresolvedPages).toEqual([]);
    const text = (await pageTexts(out)).join(' ');
    expect(text).not.toContain(from);
    expect(text).toContain(to);
    return text;
  };

  it('en una página normal, sin tocar las líneas vecinas', async () => {
    expect(await expectReplaced(await makePdf([['Precio 100', 'Total 900']]))).toContain('Total 900');
  });

  it('en páginas con /Rotate y CropBox', async () => {
    const pdf = await makePdf([['Precio 100', 'Total 900']], (p) => {
      p.setCropBox(20, 30, 360, 540);
      p.setRotation(degrees(90));
    });
    expect(await expectReplaced(pdf)).toContain('Total 900');
  });

  it('dentro de un formulario compartido, sin afectar a la otra página', async () => {
    const inner = await PDFDocument.load(await makePdf([['Precio 100', 'Total 900']]));
    const doc = await PDFDocument.create();
    const [form] = await doc.embedPdf(await inner.save());
    for (let i = 0; i < 2; i++) doc.addPage([400, 600]).drawPage(form);
    const tab = await makeTab(await doc.save());
    tab.nativeTextBlocks = tab.nativeTextBlocks.map((b) =>
      b.pageIndex === 0 && b.originalText === 'Precio 100' ? { ...b, currentText: 'Precio 250', isModified: true } : b
    );
    const { bytes, unresolvedPages } = await compileFinalPdf(tab);
    expect(unresolvedPages).toEqual([]);
    const [a, b] = await pageTexts(bytes);
    expect(a).not.toContain('Precio 100');
    expect(a).toContain('Total 900');
    expect(b).toContain('Precio 100');
  });

  it('con operadores de texto variados', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 600]);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    page.node.set(PDFName.of('Resources'), doc.context.obj({ Font: { F1: font.ref } }));
    const ops =
      'BT /F1 11 Tf 40 TL 50 540 Td (Cabecera) Tj (Precio \\061\\060\\060) \' 0 0 (Total 900) " ET ' +
      'BT /F1 1 Tf 11 0 0 11 50 300 Tm [(Precio) -278 <20313030>] TJ ET BT /F1 11 Tf 50 200 Td (Final) Tj ET';
    page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(ops)));
    const text = await expectReplaced(await doc.save(), '100', 'Precio 250');
    for (const kept of ['Cabecera', 'Total 900', 'Final']) expect(text).toContain(kept);
  });

  it('avisa si el texto está en una imagen, y convertir la página lo resuelve', async () => {
    const doc = await PDFDocument.create();
    const canvas = createCanvas(400, 600);
    const png = await doc.embedPng(canvas.toBuffer('image/png'));
    doc.addPage([400, 600]).drawImage(png, { x: 0, y: 0, width: 400, height: 600 });
    const tab = await makeTab(await doc.save());
    tab.nativeTextBlocks = [
      {
        id: 'ocr-0', pageIndex: 0, originalText: 'Precio 100', currentText: 'Precio 250', x: 0.1, y: 0.1, width: 0.2,
        height: 0.02, fontSizePt: 11, fontFamily: 'sans', color: '#000000', isModified: true, isDeleted: false,
      },
    ] as typeof tab.nativeTextBlocks;
    expect((await compileFinalPdf(tab)).unresolvedPages).toEqual([0]);
    const fixed = await compileFinalPdf(tab, { rasterizePages: [0] });
    expect(fixed.unresolvedPages).toEqual([]);
    expect(await pageTexts(fixed.bytes)).toEqual(['']);
  });

  it('crear un parche en una zona vacía no da un aviso falso', async () => {
    const tab = await makeTab(await makePdf([['Hola']]));
    tab.nativeTextBlocks.push({
      ...tab.nativeTextBlocks[0], id: 'patch-0', originalText: '', currentText: 'Nuevo', y: 0.7, isModified: true,
    });
    const { bytes, unresolvedPages } = await compileFinalPdf(tab);
    expect(unresolvedPages).toEqual([]);
    expect((await pageTexts(bytes))[0]).toContain('Nuevo');
  });
});

describe('Objetos y formularios al exportar', () => {
  it('conserva campos repetidos y los aplana si se pide', async () => {
    const tab = await makeTab(await makePdf([['Hola']], (p) => p.setRotation(degrees(90))));
    const field = { id: 'f', kind: 'form-field', fieldType: 'text', fieldName: 'nombre', fieldValue: 'Ana', pageIndex: 0, x: 0.5, y: 0.5, width: 0.2, height: 0.05, color: '#000000' };
    tab.objects = [field, { ...field, id: 'g', y: 0.7 }] as typeof tab.objects;
    const live = await PDFDocument.load((await compileFinalPdf(tab)).bytes);
    expect(live.getForm().getFields().map((f) => f.getName())).toEqual(['nombre', 'nombre_2']);
    const flat = (await compileFinalPdf(tab, { flattenForms: true })).bytes;
    expect((await pageTexts(flat))[0].match(/Ana/g)).toHaveLength(2);
  });
});
