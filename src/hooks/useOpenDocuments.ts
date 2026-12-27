import { useCallback, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { askPassword } from '../components/dialogs';
import type { QuickWorkflowOptions } from '../components/HomeWelcomeHub';
import {
  DEFAULT_BATES,
  DEFAULT_HEADER_FOOTER,
  DEFAULT_SCALE_1_100,
  DEFAULT_WATERMARK,
} from '../services/documentDefaults';
import { b64ToUint8 } from '../services/p2pCollab';
import { detectBookmarksFromBlocks, detectTablesFromBlocks, extractPdfMetadata, extractPdfPages } from '../services/pdfEngine';
import { PAGES_PER_PART, readTextPart } from '../services/progressiveText';
import type { FullDocSyncPayload } from '../services/roomProtocol';
import { snapshotOf } from '../services/tabHistory';
import { unlockPdf } from '../services/unlockPdf';
import type { DocumentTab, RecentDocEntry } from '../types/pdf';
import type { EditorState } from './useEditorState';
import { compileForOutput } from './useExports';
import type { RunSafely } from './useToast';
import type { Workspace } from './useWorkspace';

interface OpenDocumentsDeps {
  workspace: Workspace;
  editor: EditorState;
  ensureProxy: (bytes: Uint8Array) => Promise<PDFDocumentProxy>;
  addRecent: (entry: RecentDocEntry) => Promise<boolean>;
  exportAs: (tab: DocumentTab, format: 'word' | 'excel' | 'images') => Promise<void>;
  showToast: (text: string) => void;
  runSafely: RunSafely;
}

/** Todas las formas de abrir un documento en una pestaña nueva. */
export function useOpenDocuments(deps: OpenDocumentsDeps) {
  const { ensureProxy, addRecent, exportAs, showToast, runSafely } = deps;
  const { setTabs, setActiveTabId, activeTabRef } = deps.workspace;
  const { clearSelection, prepareTool } = deps.editor;
  const pendingWorkflowRef = useRef<QuickWorkflowOptions | null>(null);

  const buildDocumentTabFromBytes = useCallback(
    async (rawName: string, rawBytes: Uint8Array): Promise<DocumentTab> => {
      const { name, bytes, isProtected } = await unlockPdf(rawName, rawBytes, askPassword);
      const proxy = await ensureProxy(bytes);

      // Un documento largo se enseña con sus primeras páginas; el resto se lee después.
      const firstPages = Math.min(PAGES_PER_PART, proxy.numPages);
      const [text, metadata] = await Promise.all([readTextPart(proxy, 0, firstPages), extractPdfMetadata(bytes)]);
      const id = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const initialZoom =
        window.innerWidth < 768
          ? Math.max(0.45, Math.min(1.0, Math.round(((window.innerWidth - 28) / 595.28) * 100) / 100))
          : 1.12;

      const tab: DocumentTab = {
        id,
        name,
        pdfBytes: bytes,
        pageCount: proxy.numPages,
        currentPage: 0,
        zoom: initialZoom,
        viewMode: 'continuous',
        readingFilter: 'normal',
        bionicReading: false,
        ...text,
        ...(firstPages < proxy.numPages ? { textPendingFrom: firstPages } : {}),
        objects: [],
        metadata,
        scaleCalibration: DEFAULT_SCALE_1_100,
        watermark: DEFAULT_WATERMARK,
        headerFooter: DEFAULT_HEADER_FOOTER,
        bates: DEFAULT_BATES,
        history: [],
        historyIndex: 0,
        ...(isProtected ? { isProtected } : {}),
      };
      return { ...tab, history: [snapshotOf(tab, 'Documento abierto')] };
    },
    [ensureProxy]
  );

  const openNewTabFromBytes = useCallback(
    async (name: string, bytes: Uint8Array, fromProtected = false) => {
      try {
        const newTab = await buildDocumentTabFromBytes(name, bytes);
        if (fromProtected) newTab.isProtected = true;
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(newTab.id);
        clearSelection();

        let noRoom = false;
        const recEntry: RecentDocEntry = {
          id: newTab.id,
          name: newTab.name,
          pageCount: newTab.pageCount,
          byteLength: bytes.byteLength,
          lastOpenedAt: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          }),
          openedAt: Date.now(),
          pdfBytes: bytes,
        };
        // Lo derivado de un PDF protegido está descifrado: no se guarda en recientes.
        if (!fromProtected) {
          noRoom = !(await addRecent(recEntry));
        }

        // La herramienta que se eligió en la portada antes de tener documento.
        const workflow = pendingWorkflowRef.current;
        if (workflow) {
          pendingWorkflowRef.current = null;
          prepareTool(workflow);
          if (workflow.autoExport) {
            await exportAs(newTab, workflow.autoExport);
            return;
          }
        }

        showToast(
          newTab.isProtected
            ? 'PDF protegido: los cambios no se guardan solos. Descárgalo antes de cerrar; saldrá sin contraseña salvo que la pongas de nuevo.'
            : noRoom
              ? `Abierto: ${newTab.name}. No hay espacio para añadirlo a Recientes.`
              : `Abierto: ${newTab.name} (${newTab.pageCount} págs.)`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudo abrir el archivo.');
      }
    },
    [addRecent, buildDocumentTabFromBytes, clearSelection, exportAs, prepareTool, setActiveTabId, setTabs, showToast]
  );

  /** El PDF que comparte el anfitrión, con sus cambios y su texto ya leído. */
  const openSharedDocument = useCallback(
    async (doc: FullDocSyncPayload): Promise<DocumentTab> => {
      const opened = await buildDocumentTabFromBytes(doc.docName, b64ToUint8(doc.pdfBase64));
      const tab: DocumentTab = {
        ...opened,
        objects: doc.objects,
        nativeTextBlocks: doc.nativeTextBlocks,
        textPendingFrom: undefined,
        bookmarks: detectBookmarksFromBlocks(doc.nativeTextBlocks),
        extractedTables: detectTablesFromBlocks(doc.nativeTextBlocks, opened.pageCount),
        watermark: doc.watermark,
        headerFooter: doc.headerFooter,
        bates: doc.bates,
        ...(doc.isProtected ? { isProtected: true } : {}),
      };
      return { ...tab, history: [snapshotOf(tab, 'Documento compartido')] };
    },
    [buildDocumentTabFromBytes]
  );

  const extractPagesToNewTab = (indices: number[], name: string) =>
    runSafely(async () => {
      const tab = activeTabRef.current;
      if (!tab) return;
      const compiled = await compileForOutput(tab);
      await openNewTabFromBytes(name, await extractPdfPages(compiled, indices), tab.isProtected);
    }, 'No se pudieron extraer las páginas.');

  /** Aplica esta herramienta al próximo documento que se abra. */
  const prepareNextDocument = (opts: QuickWorkflowOptions) => {
    pendingWorkflowRef.current = opts;
  };

  return { openNewTabFromBytes, openSharedDocument, extractPagesToNewTab, prepareNextDocument };
}

export type OpenNewTab = ReturnType<typeof useOpenDocuments>['openNewTabFromBytes'];
