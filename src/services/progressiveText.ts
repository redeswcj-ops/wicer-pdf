import type { PDFDocumentProxy } from 'pdfjs-dist';
import { DocumentTab, HistorySnapshot } from '../types/pdf';
import { detectBookmarksFromBlocks, detectTablesFromBlocks, extractAllNativeTextBlocks } from './pdfEngine';

/** Páginas que se leen de una vez: las primeras bastan para enseñar el documento. */
export const PAGES_PER_PART = 20;

export type TextPart = Pick<DocumentTab, 'nativeTextBlocks' | 'bookmarks' | 'extractedTables'>;

export async function readTextPart(proxy: PDFDocumentProxy, from: number, to: number): Promise<TextPart> {
  const nativeTextBlocks = await extractAllNativeTextBlocks(proxy, from, to);
  return {
    nativeTextBlocks,
    bookmarks: detectBookmarksFromBlocks(nativeTextBlocks),
    extractedTables: detectTablesFromBlocks(nativeTextBlocks, to),
  };
}

/**
 * Añade el texto recién leído al documento y a todos sus pasos de Deshacer, para que deshacer
 * no lo haga desaparecer. Lo que era la misma lista en varios pasos lo sigue siendo: así leer
 * texto no cuenta como un cambio del usuario.
 */
export function appendTextPart(tab: DocumentTab, part: TextPart, nextFrom: number): DocumentTab {
  const grown = new Map<unknown, unknown>();
  const grow = <T>(list: T[], extra: T[]): T[] => {
    if (extra.length === 0) return list;
    if (!grown.has(list)) grown.set(list, [...list, ...extra]);
    return grown.get(list) as T[];
  };
  const extend = <S extends TextPart | HistorySnapshot>(state: S): S => ({
    ...state,
    nativeTextBlocks: grow(state.nativeTextBlocks, part.nativeTextBlocks),
    bookmarks: grow(state.bookmarks, part.bookmarks),
    extractedTables: grow(state.extractedTables, part.extractedTables),
  });
  const next = { ...extend(tab), history: tab.history.map((h) => extend(h)) };
  if (nextFrom < tab.pageCount) next.textPendingFrom = nextFrom;
  else delete next.textPendingFrom;
  return next;
}
