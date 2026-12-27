import type { DocumentTab, NativeTextBlock, PdfMetadataInfo, PdfOverlayObject } from '../types/pdf';
import type { OcrPageResult } from './conversionAndOcr';

/** Un cambio sobre un documento: recibe la pestaña y devuelve otra, sin tocar la original. */
export type TabEdit = (tab: DocumentTab) => DocumentTab;

export const addObjects =
  (...objects: PdfOverlayObject[]): TabEdit =>
  (t) => ({ ...t, objects: [...t.objects, ...objects] });

export const patchObject =
  (id: string, patch: Partial<PdfOverlayObject>): TabEdit =>
  (t) => ({ ...t, objects: t.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)) });

export const removeObject =
  (id: string): TabEdit =>
  (t) => ({ ...t, objects: t.objects.filter((o) => o.id !== id) });

export const addReply =
  (id: string, author: string, text: string): TabEdit =>
  (t) => ({
    ...t,
    objects: t.objects.map((o) =>
      o.id === id
        ? {
            ...o,
            replies: [
              ...(o.replies || []),
              {
                id: `rep-${Date.now()}`,
                author,
                text,
                createdAt: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
              },
            ],
          }
        : o
    ),
  });

/** Oculta la capa si está entera a la vista; si no, la muestra. */
export const toggleLayer =
  (layerName: string): TabEdit =>
  (t) => {
    const inLayer = (o: PdfOverlayObject) => (o.layerName || 'General') === layerName;
    const allVisible = t.objects.filter(inLayer).every((o) => o.visible !== false);
    return { ...t, objects: t.objects.map((o) => (inLayer(o) ? { ...o, visible: !allVisible } : o)) };
  };

export const addBookmark =
  (title: string, pageIndex: number): TabEdit =>
  (t) => ({
    ...t,
    bookmarks: [...t.bookmarks, { id: `bm-custom-${Date.now()}`, title, pageIndex, level: 0 }],
  });

export const patchTextBlock =
  (id: string, patch: Partial<NativeTextBlock>): TabEdit =>
  (t) => ({ ...t, nativeTextBlocks: t.nativeTextBlocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) });

export const applyRedactions: TabEdit = (t) => ({
  ...t,
  objects: t.objects.map((o) => (o.kind === 'redaction' ? { ...o, redactionApplied: true } : o)),
});

const EMPTY_METADATA: PdfMetadataInfo = {
  title: '',
  author: '',
  subject: '',
  keywords: '',
  creator: '',
  producer: '',
  creationDate: '',
  modificationDate: '',
};
export const clearMetadata: TabEdit = (t) => ({ ...t, metadata: EMPTY_METADATA });

/** Texto reconocido de una página. No cuenta como modificado: la página se ve igual hasta que se edite un dato. */
export const ocrTextBlocks = (res: OcrPageResult): NativeTextBlock[] =>
  res.lines.map((ln, idx) => ({
    id: `ocr-${res.pageIndex}-${Date.now()}-${idx}`,
    pageIndex: res.pageIndex,
    originalText: ln.text,
    currentText: ln.text,
    x: ln.x,
    y: ln.y,
    width: Math.max(0.015, ln.width),
    height: Math.max(0.009, ln.height),
    fontSizePt: ln.fontSizePt,
    fontFamily: 'sans',
    color: ln.textColor || '#111827',
    bgColor: ln.bgColor || '#ffffff',
    bold: false,
    italic: false,
    isModified: false,
    isDeleted: false,
  }));

/** Sustituye el texto reconocido antes en esa página, si lo había. */
export const replaceOcrText =
  (pageIndex: number, blocks: NativeTextBlock[]): TabEdit =>
  (t) => ({
    ...t,
    nativeTextBlocks: [
      ...t.nativeTextBlocks.filter((b) => !(b.pageIndex === pageIndex && b.id.startsWith('ocr-'))),
      ...blocks,
    ],
  });
