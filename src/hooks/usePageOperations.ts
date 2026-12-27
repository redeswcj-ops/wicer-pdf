import { type MutableRefObject, useCallback } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { askPassword } from '../components/dialogs';
import {
  addPageContent,
  cropPageContent,
  mapAfterDelete,
  mapAfterInsert,
  mapAfterReorder,
  relocatePages,
  rotatePageContent,
} from '../services/pageOps';
import {
  cropPdfPageNormalized,
  deletePdfPages,
  insertBlankPdfPage,
  mergePdfs,
  reorderPdfPages,
  rotatePdfPages,
} from '../services/pdfEngine';
import { readTextPart } from '../services/progressiveText';
import { pushHistory, redoTab, undoTab } from '../services/tabHistory';
import { unlockPdf } from '../services/unlockPdf';
import type { DocumentTab } from '../types/pdf';
import type { RunSafely } from './useToast';
import type { Workspace } from './useWorkspace';

interface PageOperationsDeps {
  workspace: Workspace;
  pageOpBusyRef: MutableRefObject<boolean>;
  /** Dice si la sala impide cambiar las páginas. Debe ser estable. */
  roomLocksPages: () => boolean;
  ensureProxy: (bytes: Uint8Array) => Promise<PDFDocumentProxy>;
  waitForText: (tab: DocumentTab) => Promise<DocumentTab | null>;
  clearSelection: () => void;
  showToast: (text: string) => void;
  runSafely: RunSafely;
}

/** Todo lo que cambia las páginas del documento, y deshacer y rehacer. */
export function usePageOperations(deps: PageOperationsDeps) {
  const { pageOpBusyRef, roomLocksPages, ensureProxy, waitForText, clearSelection, showToast, runSafely } = deps;
  const { setTabs, activeTabRef } = deps.workspace;

  /** Los invitados de una sala no pueden cambiar las páginas: solo el anfitrión reparte el documento. */
  const canChangePages = useCallback(() => {
    if (roomLocksPages()) {
      showToast('Solo el anfitrión de la sala puede cambiar las páginas.');
      return false;
    }
    if (pageOpBusyRef.current) {
      showToast('Espera a que termine la operación anterior.');
      return false;
    }
    return true;
  }, [pageOpBusyRef, roomLocksPages, showToast]);

  /**
   * Punto único para todo lo que cambia las páginas. `prepare` crea el PDF nuevo y dice
   * cómo recolocar textos, objetos, marcadores y tablas; nada de eso se pierde.
   */
  const applyPageOperation = useCallback(
    async (
      label: string,
      prepare: (
        tab: DocumentTab
      ) => Promise<{ bytes: Uint8Array; relocate: (tab: DocumentTab) => DocumentTab; currentPage?: number }>
    ): Promise<boolean> => {
      const opened = activeTabRef.current;
      if (!opened || !canChangePages()) return false;
      pageOpBusyRef.current = true;
      let done = false;
      await runSafely(async () => {
        const base = await waitForText(opened);
        if (!base) return;
        const { bytes, relocate, currentPage } = await prepare(base);
        const proxy = await ensureProxy(bytes);
        setTabs((prev) =>
          prev.map((t) => {
            if (t.id !== base.id || t.pdfBytes !== base.pdfBytes) return t;
            const next = {
              ...relocate(t),
              pdfBytes: bytes,
              pageCount: proxy.numPages,
              currentPage: Math.min(currentPage ?? t.currentPage, proxy.numPages - 1),
            };
            return pushHistory(t, next, label);
          })
        );
        clearSelection();
        showToast(label);
        done = true;
      }, `No se pudo completar: ${label}.`);
      pageOpBusyRef.current = false;
      return done;
    },
    [activeTabRef, canChangePages, clearSelection, ensureProxy, pageOpBusyRef, runSafely, setTabs, showToast, waitForText]
  );

  const rotatePage = (idx: number, deg: 90 | -90 | 180) =>
    applyPageOperation(`Rotar página ${idx + 1}`, async (tab) => ({
      bytes: await rotatePdfPages(tab.pdfBytes, [idx], deg),
      relocate: (t) => rotatePageContent(t, [idx], deg),
    }));

  const deletePage = async (idx: number) => {
    if ((activeTabRef.current?.pageCount ?? 0) <= 1) {
      showToast('El documento debe tener al menos 1 página (o cierra la pestaña con X).');
      return;
    }
    await applyPageOperation(`Eliminar página ${idx + 1}`, async (tab) => ({
      bytes: await deletePdfPages(tab.pdfBytes, [idx]),
      relocate: (t) => relocatePages(t, mapAfterDelete([idx])),
    }));
  };

  const movePage = (from: number, to: number) =>
    applyPageOperation(`Mover página ${from + 1} a ${to + 1}`, async (tab) => {
      const order = Array.from({ length: tab.pageCount }, (_, i) => i);
      const [moved] = order.splice(from, 1);
      order.splice(to, 0, moved);
      return {
        bytes: await reorderPdfPages(tab.pdfBytes, order),
        relocate: (t) => relocatePages(t, mapAfterReorder(order)),
      };
    });

  const insertBlankPage = () =>
    applyPageOperation('Insertar página en blanco', async (tab) => {
      const at = tab.currentPage + 1;
      return {
        bytes: await insertBlankPdfPage(tab.pdfBytes, at),
        relocate: (t) => relocatePages(t, mapAfterInsert(at, 1)),
      };
    });

  const cropPage = (idx: number, rect: Parameters<typeof cropPdfPageNormalized>[2]) =>
    applyPageOperation(`Recortar página ${idx + 1}`, async (tab) => {
      const crop = await cropPdfPageNormalized(tab.pdfBytes, idx, rect);
      return { bytes: crop.bytes, relocate: (t) => cropPageContent(t, idx, crop.rect) };
    });

  const mergeIntoActive = (name: string, raw: Uint8Array) =>
    applyPageOperation(`PDF fusionado con ${name}`, async (tab) => {
      const extra = await unlockPdf(name, raw, askPassword);
      const at = tab.currentPage + 1;
      const bytes = await mergePdfs(tab.pdfBytes, extra.bytes, at);
      const proxy = await ensureProxy(bytes);
      const count = proxy.numPages - tab.pageCount;
      const added = { ...(await readTextPart(proxy, at, at + count)), objects: [] };
      return {
        bytes,
        relocate: (t) => {
          const merged = addPageContent(relocatePages(t, mapAfterInsert(at, count)), added);
          return extra.isProtected ? { ...merged, isProtected: true } : merged;
        },
      };
    });

  const stepHistory = useCallback(
    async (step: typeof undoTab, verb: string) => {
      const cur = activeTabRef.current;
      const target = cur && step(cur);
      if (!cur || !target) return;
      const changesPages = target.tab.pdfBytes !== cur.pdfBytes;
      if (changesPages) {
        if (!canChangePages()) return;
        pageOpBusyRef.current = true;
      } else if (pageOpBusyRef.current) {
        return;
      }
      await runSafely(async () => {
        if (changesPages) await ensureProxy(target.tab.pdfBytes);
        // Si el documento cambió mientras tanto, se recalcula sobre el estado real.
        setTabs((prev) => prev.map((t) => (t.id === cur.id ? (step(t)?.tab ?? t) : t)));
        showToast(`${verb}: ${target.label}`);
      }, 'No se pudo recuperar el estado anterior.');
      if (changesPages) pageOpBusyRef.current = false;
    },
    [activeTabRef, canChangePages, ensureProxy, pageOpBusyRef, runSafely, setTabs, showToast]
  );

  const handleUndo = useCallback(() => void stepHistory(undoTab, 'Deshecho'), [stepHistory]);
  const handleRedo = useCallback(() => void stepHistory(redoTab, 'Rehecho'), [stepHistory]);

  return { rotatePage, deletePage, movePage, insertBlankPage, cropPage, mergeIntoActive, stepHistory, handleUndo, handleRedo };
}

export type PageOperations = ReturnType<typeof usePageOperations>;
