import { describe, expect, it } from 'vitest';
import { DEFAULT_BATES, DEFAULT_HEADER_FOOTER, DEFAULT_WATERMARK } from '../src/services/documentDefaults';
import { anonymize, approve, numberCaseFile } from '../src/services/macros';
import { addReply, ocrTextBlocks, removeObject, replaceOcrText, toggleLayer } from '../src/services/tabEdits';
import { scanDocumentForPii } from '../src/services/securityAndPii';
import type { DocumentTab, NativeTextBlock, PdfOverlayObject } from '../src/types/pdf';

const object = (id: string, extra: Partial<PdfOverlayObject> = {}) =>
  ({ id, kind: 'redaction', pageIndex: 0, x: 0, y: 0, width: 0.1, height: 0.1, color: '#000', opacity: 1, ...extra }) as PdfOverlayObject;

const tab = (objects: PdfOverlayObject[] = []) =>
  ({
    objects,
    nativeTextBlocks: [],
    metadata: { title: 'Contrato', author: 'Ana' },
    watermark: DEFAULT_WATERMARK,
    headerFooter: DEFAULT_HEADER_FOOTER,
    bates: DEFAULT_BATES,
  }) as unknown as DocumentTab;

const ocr = (pageIndex: number, text: string) =>
  ocrTextBlocks({
    pageIndex,
    lines: [{ text, x: 0.1, y: 0.1, width: 0.001, height: 0.001, fontSizePt: 11 }],
  } as unknown as Parameters<typeof ocrTextBlocks>[0]);

describe('cambios sobre un documento', () => {
  it('no tocan el original', () => {
    const before = tab([object('a'), object('b')]);
    expect(removeObject('a')(before).objects.map((o) => o.id)).toEqual(['b']);
    expect(before.objects).toHaveLength(2);
  });

  it('una capa a medias se muestra entera antes de ocultarse', () => {
    const half = tab([object('a', { layerName: 'X', visible: false }), object('b', { layerName: 'X' }), object('c')]);
    const shown = toggleLayer('X')(half);
    expect(shown.objects.map((o) => o.visible)).toEqual([true, true, undefined]);
    expect(toggleLayer('X')(shown).objects.map((o) => o.visible)).toEqual([false, false, undefined]);
  });

  it('las respuestas se añaden al comentario con su autor', () => {
    const twice = addReply('a', 'Luis', 'dos')(addReply('a', 'Ana', 'uno')(tab([object('a'), object('b')])));
    expect(twice.objects[0].replies?.map((r) => `${r.author}: ${r.text}`)).toEqual(['Ana: uno', 'Luis: dos']);
    expect(twice.objects[1].replies).toBeUndefined();
  });

  it('repetir el OCR de una página sustituye su texto y respeta las demás', () => {
    const first = replaceOcrText(1, ocr(1, 'otra'))(replaceOcrText(0, ocr(0, 'viejo'))(tab()));
    const again = replaceOcrText(0, ocr(0, 'nuevo'))(first);
    expect(again.nativeTextBlocks.map((b) => b.currentText).sort()).toEqual(['nuevo', 'otra']);
    expect(again.nativeTextBlocks.every((b) => !b.isModified && b.width >= 0.015)).toBe(true);
  });
});

describe('acciones de un toque', () => {
  it('anonimizar aplica también las marcas que ya había', () => {
    const done = anonymize([object('nueva', { redactionApplied: true })])(tab([object('previa')]));
    expect(done.objects.map((o) => [o.id, o.redactionApplied])).toEqual([['previa', true], ['nueva', true]]);
    expect(done.watermark.text).toBe('COPIA ANONIMIZADA RGPD');
    expect(done.metadata.author).toBe('Anonimizado RGPD');
  });

  it('numerar y aprobar conservan lo que había', () => {
    const done = approve(numberCaseFile(tab([object('a')])));
    expect(done.objects.map((o) => o.kind)).toEqual(['redaction', 'stamp']);
    expect(done.bates.prefix).toBe('EXP-2026-');
    expect(done.headerFooter.footerRight).toBe('Pág. {page}/{total}');
  });
});

describe('caja de los datos personales', () => {
  const block = (extra: Partial<NativeTextBlock>) =>
    ({ id: 'b', pageIndex: 0, currentText: 'NIF 12345678Z fin', x: 0.1, y: 0.1, width: 0.34, height: 0.02, fontFamily: 'sans', ...extra }) as NativeTextBlock;

  it('cubre el dato entero, con margen a los dos lados', () => {
    const [hit] = scanDocumentForPii([block({})], ['NIF/DNI']);
    const letter = 0.34 / 17;
    expect(hit.x).toBeLessThanOrEqual(0.1 + 3 * letter + 1e-9);
    expect(hit.x + hit.width).toBeGreaterThanOrEqual(0.1 + 14 * letter - 1e-9);
  });

  it('en un texto girado cubre todo el bloque', () => {
    const [hit] = scanDocumentForPii([block({ rotation: 90, width: 0.02, height: 0.34 })], ['NIF/DNI']);
    expect(hit.x).toBe(0.1);
    expect(hit.width).toBe(0.02);
    expect(hit.height).toBeGreaterThanOrEqual(0.34);
  });
});
