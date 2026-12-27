import { type MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { DocumentTab } from '../types/pdf';
import { loadPdfProxy } from '../services/pdfEngine';
import { useTextReader } from './useTextReader';
import type { RunSafely } from './useToast';
import type { Workspace } from './useWorkspace';

interface ReaderDeps {
  workspace: Workspace;
  /** Hay una operación de páginas en marcha: su PDF nuevo todavía no está en ninguna pestaña. */
  pageOpBusyRef: MutableRefObject<boolean>;
  showToast: (text: string) => void;
  runSafely: RunSafely;
}

/** Visores de los PDF abiertos y lectura de su texto. */
export function useDocumentReader({ workspace, pageOpBusyRef, showToast, runSafely }: ReaderDeps) {
  const { tabs, setTabs, activeTab } = workspace;
  // Un visor por versión del PDF: así páginas y visor nunca se desincronizan al deshacer.
  const proxiesRef = useRef(new Map<Uint8Array, PDFDocumentProxy>());
  const [, setProxyTick] = useState(0);

  const ensureProxy = useCallback(async (bytes: Uint8Array) => {
    const cached = proxiesRef.current.get(bytes);
    if (cached) return cached;
    const proxy = await loadPdfProxy(bytes);
    proxiesRef.current.set(bytes, proxy);
    setProxyTick((n) => n + 1);
    return proxy;
  }, []);

  const { readRest, withFullText } = useTextReader(
    tabs,
    setTabs,
    ensureProxy,
    useCallback(
      (from: number, to: number) => showToast(`No se pudo leer el texto de las páginas ${from} a ${to}.`),
      [showToast]
    )
  );
  const waitForText = useCallback(
    (tab: DocumentTab) => withFullText(tab, () => showToast('Terminando de leer el texto del documento…')),
    [showToast, withFullText]
  );

  const activeProxy = activeTab ? proxiesRef.current.get(activeTab.pdfBytes) || null : null;

  // Libera los visores de versiones que ya no están a la vista y carga los que falten.
  useEffect(() => {
    if (activeTab && !proxiesRef.current.has(activeTab.pdfBytes)) {
      void runSafely(() => ensureProxy(activeTab.pdfBytes), 'No se pudo mostrar el documento.');
    }
    const timer = window.setTimeout(() => {
      if (pageOpBusyRef.current) return;
      const inUse = new Set(tabs.map((t) => t.pdfBytes));
      for (const [bytes, proxy] of proxiesRef.current) {
        if (inUse.has(bytes)) continue;
        proxiesRef.current.delete(bytes);
        void proxy.destroy().catch(() => undefined);
      }
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [tabs, activeTab, ensureProxy, pageOpBusyRef, runSafely]);

  // Termina de leer el documento a la vista, también tras recargar a medias.
  const pendingTextId = activeTab?.textPendingFrom !== undefined ? activeTab.id : null;
  useEffect(() => {
    if (pendingTextId) void readRest(pendingTextId);
  }, [pendingTextId, readRest]);

  return { ensureProxy, activeProxy, withFullText, waitForText };
}
