import { Dispatch, SetStateAction, useCallback, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { DocumentTab } from '../types/pdf';
import { PAGES_PER_PART, TextPart, appendTextPart, readTextPart } from '../services/progressiveText';

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Termina de leer por partes el texto de los documentos largos, sin parar la app. */
export function useTextReader(
  tabs: DocumentTab[],
  setTabs: Dispatch<SetStateAction<DocumentTab[]>>,
  ensureProxy: (bytes: Uint8Array) => Promise<PDFDocumentProxy>,
  onUnreadable: (fromPage: number, toPage: number) => void
) {
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const jobs = useRef(new Map<string, Promise<void>>());

  const readRest = useCallback(
    (id: string): Promise<void> => {
      const running = jobs.current.get(id);
      if (running) return running;
      const find = () => tabsRef.current.find((t) => t.id === id);

      const job = (async () => {
        for (let tab = find(); tab && tab.textPendingFrom !== undefined; tab = find()) {
          const from = tab.textPendingFrom;
          const to = Math.min(from + PAGES_PER_PART, tab.pageCount);
          let part: TextPart = { nativeTextBlocks: [], bookmarks: [], extractedTables: [] };
          try {
            part = await readTextPart(await ensureProxy(tab.pdfBytes), from, to);
          } catch (err) {
            if (!find()) return;
            console.error(err);
            onUnreadable(from + 1, to);
          }
          setTabs((prev) =>
            prev.map((t) => (t.id === id && t.textPendingFrom === from ? appendTextPart(t, part, to) : t))
          );
          // Deja respirar a la interfaz y espera a que el cambio esté aplicado.
          do await pause(16);
          while (find()?.textPendingFrom === from);
        }
      })().finally(() => jobs.current.delete(id));
      jobs.current.set(id, job);
      return job;
    },
    [ensureProxy, onUnreadable, setTabs]
  );

  /** El documento con todo su texto leído; null si se cierra mientras tanto. */
  const withFullText = useCallback(
    async (tab: DocumentTab, onWait?: () => void): Promise<DocumentTab | null> => {
      if (tab.textPendingFrom === undefined) return tab;
      onWait?.();
      await readRest(tab.id);
      return tabsRef.current.find((t) => t.id === tab.id) ?? null;
    },
    [readRest]
  );

  return { readRest, withFullText };
}
