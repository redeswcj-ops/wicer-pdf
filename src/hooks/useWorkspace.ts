import { type Dispatch, type SetStateAction, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { DocumentTab, RecentDocEntry } from '../types/pdf';
import { matchSeoRoute } from '../services/seoRoutes';
import { loadRecentDocuments, loadWorkspaceFromIndexedDb, saveWorkspaceToIndexedDb } from '../services/storageVault';
import { pushHistory } from '../services/tabHistory';

/** Las pestañas abiertas y la que está a la vista ('home' es la portada). */
export function useWorkspace() {
  const [tabs, setTabs] = useState<DocumentTab[]>([]);
  const [activeTabId, setActiveTabId] = useState('home');
  const activeTabRef = useRef<DocumentTab | null>(null);

  const isHomeActive = activeTabId === 'home' || tabs.length === 0;

  const activeTab = useMemo(
    () => (isHomeActive ? null : tabs.find((t) => t.id === activeTabId) || tabs[0] || null),
    [tabs, activeTabId, isHomeActive]
  );

  // La pestaña a la vista, para lo que responde fuera del pintado.
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  // Depende solo de qué pestaña es: si cambiara con cada edición, el ajuste al ancho se repetiría sin fin.
  const activeId = activeTab?.id;
  const updateActiveTab = useCallback(
    (updater: (tab: DocumentTab) => DocumentTab, historyLabel?: string) => {
      if (!activeId) return;
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== activeId) return t;
          const updated = updater(t);
          if (!historyLabel) return updated;
          return pushHistory(t, updated, historyLabel);
        })
      );
    },
    [activeId]
  );

  return { tabs, setTabs, activeTabId, setActiveTabId, isHomeActive, activeTab, activeTabRef, updateActiveTab };
}

export type Workspace = ReturnType<typeof useWorkspace>;
export type UpdateActiveTab = Workspace['updateActiveTab'];

interface SavedWorkspaceDeps {
  workspace: Workspace;
  setRecentDocs: Dispatch<SetStateAction<RecentDocEntry[]>>;
  ensureProxy: (bytes: Uint8Array) => Promise<PDFDocumentProxy>;
  showToast: (text: string) => void;
}

/** Recupera al arrancar los documentos de la última vez y los guarda solos. Devuelve si aún está arrancando. */
export function useSavedWorkspace({ workspace, setRecentDocs, ensureProxy, showToast }: SavedWorkspaceDeps) {
  const { tabs, setTabs, activeTabId, setActiveTabId } = workspace;
  const [isInitializing, setIsInitializing] = useState(true);
  /** Documentos que no han cabido en el guardado automático y de los que ya se ha avisado. */
  const unsavedRef = useRef('');
  const unsavedSinceRef = useRef(0);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [saved, recents] = await Promise.all([
        loadWorkspaceFromIndexedDb(),
        loadRecentDocuments(),
      ]);
      if (mounted) setRecentDocs(recents);

      if (mounted && saved && saved.tabs.length > 0) {
        // Solo se prepara el documento a la vista; los demás, cuando se abra su pestaña.
        const visible = saved.tabs.find((t) => t.id === saved.activeTabId);
        let validTabs = saved.tabs;
        try {
          if (visible) await ensureProxy(visible.pdfBytes);
        } catch {
          validTabs = saved.tabs.filter((t) => t !== visible);
          showToast(`No se pudo recuperar "${visible?.name}": el archivo guardado está dañado o cifrado.`);
        }
        if (mounted && validTabs.length > 0) {
          setTabs(validTabs);
          const landedOnSeoTool = Boolean(matchSeoRoute(window.location.pathname));
          setActiveTabId(
            landedOnSeoTool || saved.activeTabId === 'home'
              ? 'home'
              : validTabs.some((t) => t.id === saved.activeTabId)
                ? saved.activeTabId
                : validTabs[0].id
          );
        }
      }
      if (mounted) setIsInitializing(false);
    })();
    return () => {
      mounted = false;
    };
  }, [ensureProxy, setActiveTabId, setRecentDocs, setTabs, showToast]);

  useEffect(() => {
    if (isInitializing) return;
    // Se espera a una pausa, pero nunca más de 8 s: leer un documento largo cambia la pestaña sin parar.
    unsavedSinceRef.current ||= Date.now();
    const wait = Math.max(0, Math.min(1100, unsavedSinceRef.current + 8000 - Date.now()));
    const timer = window.setTimeout(() => {
      unsavedSinceRef.current = 0;
      const warnOnce = (key: string, what: string) => {
        if (key && key !== unsavedRef.current) {
          showToast(`${what} Descarga tus cambios antes de cerrar.`);
        }
        unsavedRef.current = key;
      };
      saveWorkspaceToIndexedDb(tabs, activeTabId)
        .then(({ failed }) =>
          warnOnce(failed.join('\n'), `No hay espacio para guardar automáticamente «${failed.join('», «')}».`)
        )
        .catch(() => warnOnce('*', 'El guardado automático no funciona en este navegador.'));
    }, wait);
    return () => window.clearTimeout(timer);
  }, [tabs, activeTabId, isInitializing, showToast]);

  return isInitializing;
}
