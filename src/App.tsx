import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  Database,
  Lock,
  ShieldCheck,
  Sparkles,
  Wifi,
  WifiOff,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BatesConfig,
  CryptoSealInfo,
  DocumentTab,
  ExtractedTable,
  HeaderFooterConfig,
  HistorySnapshot,
  LeftPanelId,
  NativeTextBlock,
  NormalizedPoint,
  PdfMetadataInfo,
  PdfOverlayObject,
  ReadingFilter,
  RecentDocEntry,
  RibbonTabId,
  RightPanelId,
  ScaleCalibration,
  StampPreset,
  ToolId,
  UiTheme,
  WatermarkConfig,
} from './types/pdf';
import { generateTemplatePdf } from './services/demoPdfGenerator';
import {
  autoDetectFlatFormFields,
  compileFinalPdfBytes,
  cropPdfPageNormalized,
  deletePdfPages,
  detectBookmarksFromBlocks,
  detectTablesFromBlocks,
  extractAllNativeTextBlocks,
  extractPdfMetadata,
  extractPdfPages,
  insertBlankPdfPage,
  loadPdfProxy,
  mergePdfs,
  reorderPdfPages,
  rotatePdfPages,
} from './services/pdfEngine';
import {
  generateCryptographicSeal,
  piiDetectionsToRedactionObjects,
  scanDocumentForPii,
} from './services/securityAndPii';
import {
  OcrPageResult,
  createPdfFromImages,
  exportAllPagesAsImagesZip,
  exportTabToHtml,
  exportTabToMarkdown,
  exportTabToWordDocx,
  exportTablesToExcelXlsx,
  triggerBlobDownload,
} from './services/conversionAndOcr';
import {
  clearWorkspaceIndexedDb,
  loadRecentDocuments,
  loadWorkspaceFromIndexedDb,
  removeRecentDocumentEntry,
  saveRecentDocumentEntry,
  saveWorkspaceToIndexedDb,
} from './services/storageVault';
import {
  PdfPasswordProtectionConfig,
  decryptAes256VaultBytes,
  encryptAes256VaultBytes,
  encryptStandardPasswordPdf,
  generateSelfDecryptingHtmlCapsule,
  isWicerAes256Vault,
} from './services/encryptionEngine';
import {
  CollabChatMessage,
  P2PCollabSession,
  P2PWireMessage,
  PeerPresence,
  b64ToUint8,
  generateRoomCode,
  pickRandomPeerColor,
  uint8ToB64,
} from './services/p2pCollab';
import { RibbonToolbar } from './components/RibbonToolbar';
import { LeftSidebar } from './components/LeftSidebar';
import { PdfPageCanvas } from './components/PdfPageCanvas';
import { RightPanels } from './components/RightPanels';
import { ActiveModalType, StudioModals } from './components/StudioModals';
import { ReflowReaderView } from './components/ReflowReaderView';
import { PasswordEncryptModal } from './components/PasswordEncryptModal';
import { HomeWelcomeHub } from './components/HomeWelcomeHub';
import { applySeoHeadForPath, matchSeoRoute } from './services/seoRoutes';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DEFAULT_WATERMARK: WatermarkConfig = {
  enabled: false,
  text: 'CONFIDENCIAL',
  color: '#64748b',
  opacity: 0.22,
  fontSize: 54,
  rotation: 38,
  tiled: false,
};

const DEFAULT_HEADER_FOOTER: HeaderFooterConfig = {
  enabled: false,
  headerLeft: '',
  headerCenter: '',
  headerRight: '{date}',
  footerLeft: 'WICER PDF',
  footerCenter: '',
  footerRight: 'Página {page} de {total}',
  fontSize: 9,
  color: '#475569',
};

const DEFAULT_BATES: BatesConfig = {
  enabled: false,
  prefix: 'EXP-2026-',
  startNumber: 1,
  digits: 6,
  suffix: '',
  position: 'top-right',
};

const DEFAULT_SCALE_1_100: ScaleCalibration = {
  pixelsPerUnitAtBase: (150 / 595.28) / 5,
  normalizedDistanceRef: 150 / 595.28,
  realDistanceRef: 5,
  unit: 'm',
  scaleLabel: 'Escala 1:100',
};

export const App: React.FC = () => {
  const [isInitializing, setIsInitializing] = useState(true);
  const [tabs, setTabs] = useState<DocumentTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>('home'); // 'home' shows HomeWelcomeHub!
  const [currentSeoPath, setCurrentSeoPath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [recentDocs, setRecentDocs] = useState<RecentDocEntry[]>([]);
  const [pdfProxies, setPdfProxies] = useState<Record<string, pdfjsLib.PDFDocumentProxy>>({});

  const [uiTheme, setUiTheme] = useState<UiTheme>(() => {
    const stored = localStorage.getItem('wicer_ui_theme') as UiTheme | null;
    return stored && ['daylight', 'sand', 'twilight'].includes(stored) ? stored : 'daylight';
  });

  const [ribbonTab, setRibbonTab] = useState<RibbonTabId>('home');
  const [activeTool, setActiveTool] = useState<ToolId>('select');
  const [activeColor, setActiveColor] = useState<string>('#2563eb');
  const [activeStamp, setActiveStamp] = useState<StampPreset>('APROBADO');
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);

  const [leftPanel, setLeftPanel] = useState<LeftPanelId>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1024 ? 'thumbnails' : 'none'
  );
  const [rightPanel, setRightPanel] = useState<RightPanelId>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1280 ? 'ai' : 'none'
  );
  const [activeModal, setActiveModal] = useState<ActiveModalType>('none');
  const [encryptModalOpen, setEncryptModalOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [pendingSignatureUrl, setPendingSignatureUrl] = useState<string | null>(null);
  const [pendingImgTarget, setPendingImgTarget] = useState<{ pageIndex: number; pt: NormalizedPoint } | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // PWA & IndexedDB Vault state
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [vaultSavedAt, setVaultSavedAt] = useState<string | null>(null);
  const [deferredPwaPrompt, setDeferredPwaPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // P2P Real-Time Collaboration state
  const [collabUserName, setCollabUserName] = useState<string>(
    () => `Revisor-${Math.floor(100 + Math.random() * 899)}`
  );
  const [collabColor] = useState<string>(() => pickRandomPeerColor());
  const [collabConnected, setCollabConnected] = useState(false);
  const [collabRoomCode, setCollabRoomCode] = useState('');
  const [collabStatus, setCollabStatus] = useState('Desconectado');
  const [remotePeers, setRemotePeers] = useState<Record<string, PeerPresence>>({});
  const [collabChat, setCollabChat] = useState<CollabChatMessage[]>([]);

  const collabSessionRef = useRef<P2PCollabSession | null>(null);
  const lastCursorSentRef = useRef<number>(0);
  const activeTabRef = useRef<DocumentTab | null>(null);
  const pendingWorkflowRef = useRef<{
    ribbon: RibbonTabId;
    tool?: ToolId;
    modal?: ActiveModalType;
    openEncryptModal?: boolean;
    rightPanel?: RightPanelId;
    autoExport?: 'word' | 'excel' | 'images';
  } | null>(null);

  const openPdfInputRef = useRef<HTMLInputElement | null>(null);
  const mergePdfInputRef = useRef<HTMLInputElement | null>(null);
  const quickMergeInputRef = useRef<HTMLInputElement | null>(null);
  const imagesToPdfInputRef = useRef<HTMLInputElement | null>(null);
  const insertImageInputRef = useRef<HTMLInputElement | null>(null);
  const viewportScrollRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const handPanRef = useRef<{ active: boolean; startX: number; startY: number; scrollL: number; scrollT: number }>({
    active: false,
    startX: 0,
    startY: 0,
    scrollL: 0,
    scrollT: 0,
  });

  // Apply UI Theme to <html> and meta theme-color
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', uiTheme);
    localStorage.setItem('wicer_ui_theme', uiTheme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        uiTheme === 'twilight' ? '#182032' : uiTheme === 'sand' ? '#f7f3eb' : '#f4f7fd'
      );
    }
  }, [uiTheme]);

  // Keep <title>, <meta description>, and <link canonical> in sync with dedicated SEO tool routes
  useEffect(() => {
    applySeoHeadForPath(currentSeoPath);
  }, [currentSeoPath]);

  useEffect(() => {
    const onPopState = () => {
      setCurrentSeoPath(window.location.pathname);
      setActiveTabId('home');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateSeoPath = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setCurrentSeoPath(path);
    setActiveTabId('home');
  }, []);

  const activeSeoRoute = useMemo(() => matchSeoRoute(currentSeoPath), [currentSeoPath]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Listen for PWA install prompt & online/offline events
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPwaPrompt(e as BeforeInstallPromptEvent);
    };
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const buildDocumentTabFromBytes = useCallback(
    async (name: string, rawBytes: Uint8Array): Promise<DocumentTab> => {
      let bytes = rawBytes;

      if (isWicerAes256Vault(bytes)) {
        const pwd = window.prompt(`"${name}" está cifrado con AES-256-GCM. Introduce la contraseña de apertura:`);
        if (!pwd) throw new Error('Apertura cancelada.');
        bytes = await decryptAes256VaultBytes(bytes, pwd);
        name = name.replace(/\.aes256$/i, '');
      }

      let proxy: pdfjsLib.PDFDocumentProxy;
      try {
        proxy = await loadPdfProxy(bytes);
      } catch (err: unknown) {
        const errName = (err as { name?: string })?.name;
        if (errName === 'PasswordException') {
          const pwd = window.prompt(`"${name}" está protegido con contraseña PDF. Introdúcela para desbloquearlo:`);
          if (!pwd) throw new Error('Contraseña requerida para abrir el PDF.');
          proxy = await loadPdfProxy(bytes, pwd);
        } else {
          throw err;
        }
      }

      const [nativeBlocks, metadata] = await Promise.all([
        extractAllNativeTextBlocks(proxy),
        extractPdfMetadata(bytes),
      ]);
      const bookmarks = detectBookmarksFromBlocks(nativeBlocks);
      const extractedTables = detectTablesFromBlocks(nativeBlocks, proxy.numPages);
      const id = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const initialSnap: HistorySnapshot = {
        label: 'Documento abierto',
        timestamp: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
        objects: [],
        nativeTextBlocks: nativeBlocks,
        watermark: DEFAULT_WATERMARK,
        headerFooter: DEFAULT_HEADER_FOOTER,
        bates: DEFAULT_BATES,
      };

      setPdfProxies((prev) => ({ ...prev, [id]: proxy }));

      const initialZoom =
        typeof window !== 'undefined' && window.innerWidth < 768
          ? Math.max(0.45, Math.min(1.0, Math.round(((window.innerWidth - 28) / 595.28) * 100) / 100))
          : 1.12;

      return {
        id,
        name,
        pdfBytes: bytes,
        pageCount: proxy.numPages,
        currentPage: 0,
        zoom: initialZoom,
        viewMode: 'continuous',
        readingFilter: 'normal',
        bionicReading: false,
        nativeTextBlocks: nativeBlocks,
        objects: [],
        bookmarks,
        metadata,
        scaleCalibration: DEFAULT_SCALE_1_100,
        watermark: DEFAULT_WATERMARK,
        headerFooter: DEFAULT_HEADER_FOOTER,
        bates: DEFAULT_BATES,
        history: [initialSnap],
        historyIndex: 0,
        extractedTables,
      };
    },
    []
  );

  const openNewTabFromBytes = useCallback(
    async (name: string, bytes: Uint8Array) => {
      try {
        const newTab = await buildDocumentTabFromBytes(name, bytes);
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(newTab.id);
        setSelectedObjectId(null);

        // Save in recent documents history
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
          pdfBytes: bytes,
        };
        await saveRecentDocumentEntry(recEntry);
        setRecentDocs(await loadRecentDocuments());

        // Apply pending quick workflow if triggered from Home Page
        if (pendingWorkflowRef.current) {
          const wf = pendingWorkflowRef.current;
          pendingWorkflowRef.current = null;
          setRibbonTab(wf.ribbon);
          if (wf.tool) setActiveTool(wf.tool);
          if (wf.modal) setActiveModal(wf.modal);
          if (wf.openEncryptModal) setEncryptModalOpen(true);
          if (wf.rightPanel) setRightPanel(wf.rightPanel);
          if (wf.autoExport === 'word') {
            showToast('Convirtiendo PDF a Microsoft Word (.docx)...');
            const blob = await exportTabToWordDocx(newTab);
            triggerBlobDownload(blob, `${newTab.name.replace(/\.pdf$/i, '')}.docx`);
            showToast('¡Descargado! PDF convertido a Word (.docx).');
            return;
          }
          if (wf.autoExport === 'excel') {
            const blob = exportTablesToExcelXlsx(newTab);
            triggerBlobDownload(blob, `${newTab.name.replace(/\.pdf$/i, '')}.xlsx`);
            showToast('¡Descargado! Tablas exportadas a Excel (.xlsx).');
            return;
          }
          if (wf.autoExport === 'images') {
            showToast('Convirtiendo páginas a imágenes PNG (.zip)...');
            const zipBlob = await exportAllPagesAsImagesZip(
              newTab.pdfBytes,
              newTab.name.replace(/\.pdf$/i, '')
            );
            triggerBlobDownload(zipBlob, `${newTab.name.replace(/\.pdf$/i, '')}_imagenes.zip`);
            showToast('¡Descargado! Imágenes PNG guardadas en .zip.');
            return;
          }
        }

        showToast(`Abierto: ${newTab.name} (${newTab.pageCount} págs.)`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudo abrir el archivo.');
      }
    },
    [buildDocumentTabFromBytes, showToast]
  );

  // Boot: Load recent documents & previous open tabs if any; default to Home Page when empty!
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [saved, recents] = await Promise.all([
        loadWorkspaceFromIndexedDb(),
        loadRecentDocuments(),
      ]);
      if (mounted) setRecentDocs(recents);

      if (mounted && saved && saved.tabs.length > 0) {
        const proxyMap: Record<string, pdfjsLib.PDFDocumentProxy> = {};
        for (const t of saved.tabs) {
          try {
            proxyMap[t.id] = await loadPdfProxy(t.pdfBytes);
          } catch {
            // Skip invalid tab
          }
        }
        const validTabs = saved.tabs.filter((t) => Boolean(proxyMap[t.id]));
        if (mounted && validTabs.length > 0) {
          setPdfProxies(proxyMap);
          setTabs(validTabs);
          const landedOnSeoTool = Boolean(matchSeoRoute(window.location.pathname));
          setActiveTabId(
            landedOnSeoTool || saved.activeTabId === 'home'
              ? 'home'
              : validTabs.some((t) => t.id === saved.activeTabId)
                ? saved.activeTabId
                : validTabs[0].id
          );
          setVaultSavedAt(saved.lastSavedAt);
        }
      }
      if (mounted) setIsInitializing(false);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Debounced Auto-Save to IndexedDB Vault (including empty/Home state!)
  useEffect(() => {
    if (isInitializing) return;
    const timer = window.setTimeout(() => {
      saveWorkspaceToIndexedDb(tabs, activeTabId)
        .then((info) => setVaultSavedAt(info.lastSavedAt))
        .catch(() => {
          // Ignore quota issues silently
        });
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [tabs, activeTabId, isInitializing]);

  const isHomeActive = activeTabId === 'home' || tabs.length === 0;

  const activeTab = useMemo(
    () => (isHomeActive ? null : tabs.find((t) => t.id === activeTabId) || tabs[0] || null),
    [tabs, activeTabId, isHomeActive]
  );

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const activeProxy = activeTab ? pdfProxies[activeTab.id] || null : null;

  const updateActiveTab = useCallback(
    (updater: (tab: DocumentTab) => DocumentTab, historyLabel?: string, broadcastP2P = true) => {
      if (!activeTab) return;
      let nextObjectsForP2P: PdfOverlayObject[] | null = null;

      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== activeTab.id) return t;
          const updated = updater(t);
          if (updated.objects !== t.objects) {
            nextObjectsForP2P = updated.objects;
          }
          if (!historyLabel) return updated;

          const nextSnap: HistorySnapshot = {
            label: historyLabel,
            timestamp: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
            objects: updated.objects,
            nativeTextBlocks: updated.nativeTextBlocks,
            watermark: updated.watermark,
            headerFooter: updated.headerFooter,
            bates: updated.bates,
          };
          const slicedHistory = updated.history.slice(0, updated.historyIndex + 1);
          return {
            ...updated,
            history: [...slicedHistory, nextSnap].slice(-25),
            historyIndex: Math.min(24, slicedHistory.length),
          };
        })
      );

      if (broadcastP2P && nextObjectsForP2P && collabSessionRef.current) {
        collabSessionRef.current.broadcast({
          type: 'objects-update',
          senderId: collabSessionRef.current.localPeerId,
          objects: nextObjectsForP2P,
        });
      }
    },
    [activeTab]
  );

  // =========================================================================
  // P2P WEBRTC + BROADCASTCHANNEL COLLABORATION HANDLERS
  // =========================================================================

  const jumpToPage = useCallback((pageIndex: number) => {
    const cur = activeTabRef.current;
    if (!cur) return;
    const clamped = Math.max(0, Math.min(cur.pageCount - 1, pageIndex));
    setTabs((prev) => prev.map((t) => (t.id === cur.id ? { ...t, currentPage: clamped } : t)));
    const el = pageRefs.current[clamped];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleIncomingP2PMessage = useCallback(
    async (msg: P2PWireMessage) => {
      const session = collabSessionRef.current;
      const curTab = activeTabRef.current;

      if (msg.type === 'hello') {
        setRemotePeers((prev) => ({
          ...prev,
          [msg.senderId]: {
            peerId: msg.senderId,
            userName: msg.userName,
            color: msg.color,
            pageIndex: 0,
            x: 0.5,
            y: 0.5,
            lastSeen: Date.now(),
          },
        }));
        showToast(`${msg.userName} se ha unido a la sala P2P.`);
        return;
      }

      if (msg.type === 'request-full-sync') {
        setRemotePeers((prev) => ({
          ...prev,
          [msg.senderId]: {
            peerId: msg.senderId,
            userName: msg.userName,
            color: msg.color,
            pageIndex: 0,
            x: 0.5,
            y: 0.5,
            lastSeen: Date.now(),
          },
        }));
        if (session && session.isHost && curTab) {
          session.broadcast({
            type: 'full-sync',
            senderId: session.localPeerId,
            payload: {
              docName: curTab.name,
              pdfBase64: uint8ToB64(curTab.pdfBytes),
              objects: curTab.objects,
              nativeTextBlocks: curTab.nativeTextBlocks,
              watermark: curTab.watermark,
              headerFooter: curTab.headerFooter,
              bates: curTab.bates,
            },
          });
        }
        return;
      }

      if (msg.type === 'full-sync' && session && !session.isHost) {
        const pdfBytes = b64ToUint8(msg.payload.pdfBase64);
        const syncedTab = await buildDocumentTabFromBytes(msg.payload.docName, pdfBytes);
        const hydrated: DocumentTab = {
          ...syncedTab,
          objects: msg.payload.objects,
          nativeTextBlocks: msg.payload.nativeTextBlocks,
          watermark: msg.payload.watermark,
          headerFooter: msg.payload.headerFooter,
          bates: msg.payload.bates,
        };
        setTabs((prev) => [...prev, hydrated]);
        setActiveTabId(hydrated.id);
        showToast(`Documento sincronizado en vivo: ${msg.payload.docName}`);
        return;
      }

      if (msg.type === 'cursor') {
        setRemotePeers((prev) => ({
          ...prev,
          [msg.senderId]: {
            peerId: msg.senderId,
            userName: msg.userName,
            color: msg.color,
            pageIndex: msg.pageIndex,
            x: msg.x,
            y: msg.y,
            lastSeen: Date.now(),
          },
        }));
        return;
      }

      if (msg.type === 'objects-update' && curTab) {
        setTabs((prev) => prev.map((t) => (t.id === curTab.id ? { ...t, objects: msg.objects } : t)));
        return;
      }

      if (msg.type === 'native-text-update' && curTab) {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === curTab.id
              ? {
                  ...t,
                  nativeTextBlocks: t.nativeTextBlocks.map((b) =>
                    b.id === msg.blockId ? { ...b, ...msg.patch } : b
                  ),
                }
              : t
          )
        );
        return;
      }

      if (msg.type === 'presenter-jump') {
        jumpToPage(msg.pageIndex);
        showToast(`${msg.userName} guió la vista a la Página ${msg.pageIndex + 1}`);
        return;
      }

      if (msg.type === 'chat') {
        setCollabChat((prev) => [...prev, msg.msg]);
      }
    },
    [buildDocumentTabFromBytes, jumpToPage, showToast]
  );

  const startCollabRoom = useCallback(
    (code: string, isHost: boolean) => {
      collabSessionRef.current?.destroy();
      setRemotePeers({});
      const session = new P2PCollabSession({
        roomCode: code,
        isHost,
        userName: collabUserName,
        color: collabColor,
        onMessage: handleIncomingP2PMessage,
        onStatus: setCollabStatus,
      });
      collabSessionRef.current = session;
      setCollabRoomCode(session.roomCode);
      setCollabConnected(true);
      setRightPanel('collab');
    },
    [collabColor, collabUserName, handleIncomingP2PMessage]
  );

  // Windows Desktop PWA File Handler ("Abrir con -> WICER PDF" in Windows Explorer)
  useEffect(() => {
    const winWithLaunch = window as Window & {
      launchQueue?: {
        setConsumer: (cb: (params: { files?: Array<{ getFile: () => Promise<File> }> }) => void) => void;
      };
    };
    if (winWithLaunch.launchQueue) {
      winWithLaunch.launchQueue.setConsumer(async (launchParams) => {
        if (!launchParams.files || launchParams.files.length === 0) return;
        for (const handle of launchParams.files) {
          const file = await handle.getFile();
          const buf = new Uint8Array(await file.arrayBuffer());
          await openNewTabFromBytes(file.name, buf);
        }
      });
    }
  }, [openNewTabFromBytes]);

  // Auto-join ?room=WICER-XXXXXX if present in URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam && !collabSessionRef.current) {
      startCollabRoom(roomParam, false);
    }
    return () => {
      collabSessionRef.current?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const replaceActivePdfBinary = useCallback(
    async (newBytes: Uint8Array, label: string) => {
      if (!activeTab) return;
      const proxy = await loadPdfProxy(newBytes);
      const nativeBlocks = await extractAllNativeTextBlocks(proxy);
      const bookmarks = detectBookmarksFromBlocks(nativeBlocks);
      const extractedTables = detectTablesFromBlocks(nativeBlocks, proxy.numPages);

      setPdfProxies((prev) => ({ ...prev, [activeTab.id]: proxy }));
      updateActiveTab(
        (t) => ({
          ...t,
          pdfBytes: newBytes,
          pageCount: proxy.numPages,
          currentPage: Math.min(t.currentPage, proxy.numPages - 1),
          nativeTextBlocks: nativeBlocks,
          bookmarks,
          extractedTables,
        }),
        label
      );
      showToast(label);
    },
    [activeTab, updateActiveTab, showToast]
  );

  const handleUndo = useCallback(() => {
    if (!activeTab || activeTab.historyIndex <= 0) return;
    const targetIdx = activeTab.historyIndex - 1;
    const snap = activeTab.history[targetIdx];
    updateActiveTab((t) => ({
      ...t,
      objects: snap.objects,
      nativeTextBlocks: snap.nativeTextBlocks,
      watermark: snap.watermark,
      headerFooter: snap.headerFooter,
      bates: snap.bates,
      historyIndex: targetIdx,
    }));
    showToast(`Deshecho: ${snap.label}`);
  }, [activeTab, updateActiveTab, showToast]);

  const handleRedo = useCallback(() => {
    if (!activeTab || activeTab.historyIndex >= activeTab.history.length - 1) return;
    const targetIdx = activeTab.historyIndex + 1;
    const snap = activeTab.history[targetIdx];
    updateActiveTab((t) => ({
      ...t,
      objects: snap.objects,
      nativeTextBlocks: snap.nativeTextBlocks,
      watermark: snap.watermark,
      headerFooter: snap.headerFooter,
      bates: snap.bates,
      historyIndex: targetIdx,
    }));
    showToast(`Rehecho: ${snap.label}`);
  }, [activeTab, updateActiveTab, showToast]);

  const clampZoom = useCallback((z: number) => Math.max(0.25, Math.min(4.0, Math.round(z * 100) / 100)), []);

  const setTabZoom = useCallback(
    (nextZoom: number) => {
      const clamped = clampZoom(nextZoom);
      updateActiveTab((t) => ({ ...t, zoom: clamped }), undefined, false);
    },
    [clampZoom, updateActiveTab]
  );

  const handleFitWidth = useCallback(() => {
    const el = viewportScrollRef.current;
    if (!el) return;
    const availW = Math.max(320, el.clientWidth - 64);
    setTabZoom(availW / 595.28);
  }, [setTabZoom]);

  const handleFitPage = useCallback(() => {
    const el = viewportScrollRef.current;
    if (!el) return;
    const availH = Math.max(320, el.clientHeight - 72);
    setTabZoom(availH / 841.89);
  }, [setTabZoom]);

  // Ctrl + Mouse Wheel & 2-Finger Touch Pinch-to-Zoom over the PDF viewport
  useEffect(() => {
    const el = viewportScrollRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const cur = activeTabRef.current;
        if (!cur) return;
        const step = e.deltaY < 0 ? 0.12 : -0.12;
        const next = Math.max(0.25, Math.min(4.0, Math.round((cur.zoom + step) * 100) / 100));
        setTabs((prev) => prev.map((t) => (t.id === cur.id ? { ...t, zoom: next } : t)));
      }
    };

    let pinchStartDist = 0;
    let pinchStartZoom = 1;

    const getTouchDist = (touches: TouchList) =>
      Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2 && activeTabRef.current) {
        pinchStartDist = getTouchDist(e.touches);
        pinchStartZoom = activeTabRef.current.zoom;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartDist > 0 && activeTabRef.current) {
        e.preventDefault();
        const dist = getTouchDist(e.touches);
        const ratio = dist / pinchStartDist;
        const next = Math.max(0.25, Math.min(4.0, Math.round(pinchStartZoom * ratio * 100) / 100));
        const curId = activeTabRef.current.id;
        setTabs((prev) => prev.map((t) => (t.id === curId ? { ...t, zoom: next } : t)));
      }
    };

    const onTouchEnd = () => {
      pinchStartDist = 0;
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [activeTab?.id]);

  // Global keyboard shortcuts (Ctrl+K, Ctrl+Z, Ctrl+Y, Ctrl++/Ctrl+-/Ctrl+0, Delete, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveModal((m) => (m === 'command' ? 'none' : 'command'));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) {
        const cur = activeTabRef.current;
        if (cur) {
          e.preventDefault();
          setTabZoom(cur.zoom + 0.15);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === '-' || e.key === '_')) {
        const cur = activeTabRef.current;
        if (cur) {
          e.preventDefault();
          setTabZoom(cur.zoom - 0.15);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        if (activeTabRef.current) {
          e.preventDefault();
          setTabZoom(1.0);
        }
        return;
      }
      if (!isTyping && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (!isTyping && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (!isTyping && (e.key === 'Delete' || e.key === 'Backspace') && selectedObjectId) {
        e.preventDefault();
        updateActiveTab(
          (t) => ({ ...t, objects: t.objects.filter((o) => o.id !== selectedObjectId) }),
          'Eliminar objeto'
        );
        setSelectedObjectId(null);
      }
      if (e.key === 'Escape') {
        setActiveModal('none');
        setEncryptModalOpen(false);
        setPendingSignatureUrl(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, selectedObjectId, setTabZoom, updateActiveTab]);

  const handleExportPdf = async (opts?: {
    flattenForms?: boolean;
    sanitizeMetadata?: boolean;
    burnPermanentRedactions?: boolean;
  }) => {
    if (!activeTab) return;
    showToast('Compilando PDF final con ediciones y seguridad...');
    const compiled = await compileFinalPdfBytes(activeTab, {
      flattenForms: opts?.flattenForms,
      sanitizeMetadata: opts?.sanitizeMetadata,
      burnPermanentRedactions: opts?.burnPermanentRedactions ?? true,
    });
    const suffix = opts?.sanitizeMetadata ? '_sanitizado' : opts?.flattenForms ? '_aplanado' : '_editado';
    const outName = `${activeTab.name.replace(/\.pdf$/i, '')}${suffix}.pdf`;
    triggerBlobDownload(new Blob([new Uint8Array(compiled)], { type: 'application/pdf' }), outName);
    showToast(`PDF exportado: ${outName}`);
  };

  const handleConfirmPasswordEncrypt = async (cfg: PdfPasswordProtectionConfig) => {
    if (!activeTab) return;
    const compiled = await compileFinalPdfBytes(activeTab, { burnPermanentRedactions: true });
    const baseName = activeTab.name.replace(/\.pdf$/i, '');

    if (cfg.mode === 'standard-pdf') {
      const encryptedPdf = await encryptStandardPasswordPdf(compiled, cfg);
      triggerBlobDownload(
        new Blob([new Uint8Array(encryptedPdf)], { type: 'application/pdf' }),
        `${baseName}_protegido.pdf`
      );
      showToast('PDF estándar protegido con contraseña exportado (.pdf)');
      return;
    }

    if (cfg.mode === 'aes256-vault') {
      const vault = await encryptAes256VaultBytes(compiled, cfg.userPassword);
      triggerBlobDownload(
        new Blob([new Uint8Array(vault)], { type: 'application/octet-stream' }),
        `${baseName}.pdf.aes256`
      );
      showToast('Bóveda binaria AES-256-GCM exportada (.pdf.aes256)');
      return;
    }

    const htmlCapsule = await generateSelfDecryptingHtmlCapsule(compiled, cfg.userPassword, `${baseName}.pdf`);
    triggerBlobDownload(
      new Blob([htmlCapsule], { type: 'text/html;charset=utf-8' }),
      `${baseName}_capsula_AES256.html`
    );
    showToast('Cápsula HTML auto-descifrable AES-256-GCM descargada (.html)');
  };

  const handleAutoScanPii = () => {
    if (!activeTab) return;
    const detections = scanDocumentForPii(activeTab.nativeTextBlocks, [
      'NIF/DNI',
      'IBAN',
      'TARJETA',
      'EMAIL',
      'TELEFONO',
    ]);
    if (detections.length === 0) {
      showToast('No se detectaron datos personales PII expuestos.');
      return;
    }
    const redObjs = piiDetectionsToRedactionObjects(detections, false);
    updateActiveTab((t) => ({ ...t, objects: [...t.objects, ...redObjs] }), `Marcar ${redObjs.length} datos PII`);
    setRightPanel('security');
    showToast(`${redObjs.length} datos PII marcados para censura RGPD.`);
  };

  const handleApplyAllRedactions = () => {
    if (!activeTab) return;
    const hasRedactions = activeTab.objects.some((o) => o.kind === 'redaction');
    if (!hasRedactions) {
      showToast('Marca primero áreas de censura o usa Auto-Detectar PII.');
      return;
    }
    updateActiveTab(
      (t) => ({
        ...t,
        objects: t.objects.map((o) => (o.kind === 'redaction' ? { ...o, redactionApplied: true } : o)),
      }),
      'Aplicar censura permanente'
    );
    showToast('Censura aplicada. Al exportar el PDF se quemará irreversiblemente en píxeles.');
  };

  const handleRunMacroPipeline = async (pipelineId: string) => {
    if (!activeTab) return;
    if (pipelineId === 'gdpr-shield') {
      const detections = scanDocumentForPii(activeTab.nativeTextBlocks, [
        'NIF/DNI',
        'IBAN',
        'TARJETA',
        'EMAIL',
        'TELEFONO',
      ]);
      const redObjs = piiDetectionsToRedactionObjects(detections, true);
      updateActiveTab(
        (t) => ({
          ...t,
          objects: [
            ...t.objects.map((o) => (o.kind === 'redaction' ? { ...o, redactionApplied: true } : o)),
            ...redObjs,
          ],
          watermark: {
            ...t.watermark,
            enabled: true,
            text: 'COPIA ANONIMIZADA RGPD',
            color: '#dc2626',
            opacity: 0.18,
          },
          metadata: {
            ...t.metadata,
            author: 'Anonimizado RGPD',
            creator: 'WICER PDF Zero-Leak',
            producer: 'WICER PDF Zero-Leak',
          },
        }),
        'Macro: Blindaje Integral RGPD'
      );
      showToast(`Pipeline RGPD completado (${redObjs.length} datos PII censurados + marca de agua + metadatos limpios).`);
      return;
    }

    if (pipelineId === 'legal-court-bundle') {
      const seal = await generateCryptographicSeal(
        activeTab.pdfBytes,
        'Departamento Jurídico Corporativo',
        'Foliado Oficial & Auditoría'
      );
      updateActiveTab(
        (t) => ({
          ...t,
          bates: {
            ...t.bates,
            enabled: true,
            prefix: 'EXP-2026-',
            startNumber: 1,
            digits: 6,
            position: 'top-right',
          },
          headerFooter: {
            ...t.headerFooter,
            enabled: true,
            footerLeft: 'EXPEDIENTE JUDICIAL VERIFICADO',
            footerRight: 'Folio {page} de {total} ({date})',
          },
          cryptoSeal: seal,
        }),
        'Macro: Dossier Judicial Bates + Hash'
      );
      showToast('Pipeline Judicial completado: Foliado Bates + Pie Oficial + Sello SHA-256/ECDSA.');
      return;
    }

    if (pipelineId === 'executive-approval') {
      const approvalStamp: PdfOverlayObject = {
        id: `macro-stamp-${Date.now()}`,
        pageIndex: 0,
        kind: 'stamp',
        x: 0.66,
        y: 0.12,
        width: 0.26,
        height: 0.075,
        color: '#059669',
        opacity: 0.95,
        stampPreset: 'APROBADO',
        includeTimestamp: true,
        layerName: 'Sellos',
        visible: true,
      };
      updateActiveTab(
        (t) => ({
          ...t,
          objects: [...t.objects, approvalStamp],
          headerFooter: {
            ...t.headerFooter,
            enabled: true,
            footerLeft: 'CONFIDENCIAL - DISTRIBUCIÓN CONTROLADA',
            footerRight: 'Pág. {page}/{total}',
          },
        }),
        'Macro: Cierre Ejecutivo'
      );
      jumpToPage(0);
      showToast('Pipeline Ejecutivo completado: Sello APROBADO en portada + pie confidencial.');
    }
  };

  const handleToggleTts = () => {
    if (!('speechSynthesis' in window) || !activeTab) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    const pageText = activeTab.nativeTextBlocks
      .filter((b) => b.pageIndex === activeTab.currentPage && !b.isDeleted)
      .map((b) => b.currentText)
      .join('. ');
    if (!pageText.trim()) {
      showToast('No hay texto seleccionable en esta página. Prueba OCR primero.');
      return;
    }
    const utter = new SpeechSynthesisUtterance(pageText);
    utter.lang = 'es-ES';
    utter.onend = () => setIsSpeaking(false);
    utter.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const commands = useMemo(
    () => [
      {
        id: 'go-home',
        label: 'Ir a la Página de Inicio de WICER PDF',
        category: 'Navegación',
        run: () => setActiveTabId('home'),
      },
      {
        id: 'theme-daylight',
        label: 'Cambiar Ambiente Visual a Claro Zafiro',
        category: 'Tema Visual',
        run: () => setUiTheme('daylight'),
      },
      {
        id: 'theme-sand',
        label: 'Cambiar Ambiente Visual a Crema Cálido',
        category: 'Tema Visual',
        run: () => setUiTheme('sand'),
      },
      {
        id: 'theme-twilight',
        label: 'Cambiar Ambiente Visual a Oscuro Nórdico Suave',
        category: 'Tema Visual',
        run: () => setUiTheme('twilight'),
      },
      {
        id: 'encrypt-aes',
        label: 'Cifrar con Contraseña PDF / Cápsula AES-256-GCM',
        category: 'Seguridad AES-256',
        run: () => {
          if (activeTab) setEncryptModalOpen(true);
          else showToast('Abre un documento primero para cifrarlo.');
        },
      },
      {
        id: 'p2p-collab',
        label: 'Abrir Sala de Colaboración P2P en Tiempo Real (WebRTC)',
        category: 'Colaboración P2P',
        run: () => setRightPanel('collab'),
      },
      {
        id: 'edit-native',
        label: 'Activar Edición Directa de Texto PDF Nativo',
        category: 'Editar',
        run: () => {
          setRibbonTab('edit');
          setActiveTool('edit-native-text');
        },
      },
      {
        id: 'auto-pii',
        label: 'Escanear y Marcar Datos Personales PII (RGPD)',
        category: 'Proteger',
        run: handleAutoScanPii,
      },
      {
        id: 'esign',
        label: 'Abrir Estudio de Firma Electrónica (eSign)',
        category: 'Proteger',
        run: () => {
          if (activeTab) setActiveModal('signature');
        },
      },
      {
        id: 'ocr',
        label: 'Ejecutar OCR Local Multilingüe (Tesseract WASM)',
        category: 'Convertir',
        run: () => {
          if (activeTab) setActiveModal('ocr');
        },
      },
      {
        id: 'diff',
        label: 'Comparar Dos Versiones de PDF (Diff Visual & Semántico)',
        category: 'Medir / AEC',
        run: () => {
          if (activeTab) setActiveModal('compare');
        },
      },
      {
        id: 'reset-vault',
        label: 'Limpiar Bóveda Local Persistente (IndexedDB)',
        category: 'PWA & Bóveda',
        run: async () => {
          await clearWorkspaceIndexedDb();
          setRecentDocs([]);
          setVaultSavedAt(null);
          showToast('Bóveda local IndexedDB limpiada.');
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTab]
  );

  if (isInitializing) {
    return (
      <div className="h-screen w-screen bg-app-canvas flex flex-col items-center justify-center gap-3 text-app-text">
        <Sparkles className="w-8 h-8 text-indigo-600 animate-spin" />
        <div className="text-sm font-semibold">Inicializando WICER PDF...</div>
      </div>
    );
  }

  const selectedObject = activeTab ? activeTab.objects.find((o) => o.id === selectedObjectId) || null : null;
  const activePeersArray = Object.values(remotePeers);

  const pagesToRender = activeTab
    ? activeTab.viewMode === 'single'
      ? [activeTab.currentPage]
      : activeTab.viewMode === 'two-page'
        ? [activeTab.currentPage, Math.min(activeTab.pageCount - 1, activeTab.currentPage + 1)].filter(
            (v, i, arr) => arr.indexOf(v) === i
          )
        : Array.from({ length: activeTab.pageCount }).map((_, i) => i)
    : [];

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        const files = Array.from(e.dataTransfer.files);
        const docFiles = files.filter(
          (f) =>
            f.type === 'application/pdf' ||
            f.name.toLowerCase().endsWith('.pdf') ||
            f.name.toLowerCase().endsWith('.aes256')
        );
        const imgFiles = files.filter((f) => f.type.startsWith('image/'));
        for (const pf of docFiles) {
          const buf = new Uint8Array(await pf.arrayBuffer());
          await openNewTabFromBytes(pf.name, buf);
        }
        if (imgFiles.length > 0) {
          const pdfBytes = await createPdfFromImages(imgFiles);
          await openNewTabFromBytes('Imagenes_Convertidas.pdf', pdfBytes);
        }
      }}
      className="fixed inset-0 h-[100dvh] w-screen flex flex-col bg-app-canvas text-app-text overflow-hidden"
    >
      {/* Hidden File Inputs */}
      <input
        ref={openPdfInputRef}
        type="file"
        accept="application/pdf,.pdf,.aes256"
        multiple
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files || []);
          for (const f of files) {
            const bytes = new Uint8Array(await f.arrayBuffer());
            await openNewTabFromBytes(f.name, bytes);
          }
          e.target.value = '';
        }}
      />

      <input
        ref={mergePdfInputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f || !activeTab) return;
          const extra = new Uint8Array(await f.arrayBuffer());
          const merged = await mergePdfs(activeTab.pdfBytes, extra, activeTab.currentPage + 1);
          await replaceActivePdfBinary(merged, `PDF fusionado con ${f.name}`);
          e.target.value = '';
        }}
      />

      <input
        ref={quickMergeInputRef}
        type="file"
        accept="application/pdf"
        multiple
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (files.length === 0) return;
          try {
            let combined: Uint8Array = new Uint8Array(await files[0].arrayBuffer());
            if (files.length === 1) {
              await openNewTabFromBytes(files[0].name, combined);
              setRibbonTab('organize');
              showToast('PDF abierto. Pulsa "Fusionar PDF" para añadir el segundo documento.');
              return;
            }
            showToast(`Uniendo ${files.length} archivos PDF...`);
            for (let i = 1; i < files.length; i++) {
              const nextBytes = new Uint8Array(await files[i].arrayBuffer());
              combined = await mergePdfs(combined, nextBytes);
            }
            await openNewTabFromBytes(`Unido_${files.length}_PDFs.pdf`, combined);
            setRibbonTab('organize');
            showToast(`¡Listo! ${files.length} PDFs unidos en un solo documento.`);
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'No se pudieron unir los archivos PDF.');
          }
        }}
      />

      <input
        ref={imagesToPdfInputRef}
        type="file"
        accept="image/png,image/jpeg"
        multiple
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files || []);
          if (files.length === 0) return;
          const bytes = await createPdfFromImages(files);
          await openNewTabFromBytes('Album_Imagenes.pdf', bytes);
          e.target.value = '';
        }}
      />

      <input
        ref={insertImageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f || !pendingImgTarget) return;
          const reader = new FileReader();
          reader.onload = () => {
            const newImgObj: PdfOverlayObject = {
              id: `img-${Date.now()}`,
              pageIndex: pendingImgTarget.pageIndex,
              kind: 'image',
              x: pendingImgTarget.pt.x,
              y: pendingImgTarget.pt.y,
              width: 0.28,
              height: 0.18,
              color: '#000000',
              opacity: 1,
              imageDataUrl: String(reader.result),
              layerName: 'Imágenes',
              visible: true,
            };
            updateActiveTab((t) => ({ ...t, objects: [...t.objects, newImgObj] }), 'Insertar imagen');
            setSelectedObjectId(newImgObj.id);
            setActiveTool('select');
          };
          reader.readAsDataURL(f);
          e.target.value = '';
        }}
      />

      {/* Drag & Drop Overlay */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-indigo-900/65 backdrop-blur-xs border-4 border-dashed border-indigo-400 flex items-center justify-center pointer-events-none">
          <div className="text-center space-y-2 bg-app-panel px-8 py-6 rounded-3xl shadow-2xl border border-app-border">
            <Sparkles className="w-10 h-10 text-indigo-600 mx-auto" />
            <div className="text-lg font-bold text-app-text">
              Suelta tus archivos PDF, Bóvedas .AES256 o Imágenes aquí
            </div>
            <div className="text-xs text-app-sec">
              Procesamiento y descifrado 100% local en WebAssembly / WebCrypto
            </div>
          </div>
        </div>
      )}

      {/* Pending Signature Banner */}
      {pendingSignatureUrl && (
        <div className="bg-indigo-600 text-white text-xs py-1.5 px-4 flex items-center justify-center gap-3 z-40 shadow">
          <span className="font-semibold">
            Firma electrónica lista: haz clic en cualquier punto de la página PDF donde desees estamparla.
          </span>
          <button
            type="button"
            onClick={() => setPendingSignatureUrl(null)}
            className="underline text-indigo-100 hover:text-white"
          >
            Cancelar
          </button>
        </div>
      )}

      {/* Top Multi-Tab & Foxit-Style Ribbon */}
      <RibbonToolbar
        tabs={tabs}
        activeTab={activeTab}
        isHomeActive={isHomeActive}
        onSelectHome={() => {
          setActiveTabId('home');
          setSelectedObjectId(null);
        }}
        onSelectDocTab={(id) => {
          setActiveTabId(id);
          setSelectedObjectId(null);
        }}
        onCloseDocTab={(id) => {
          const remaining = tabs.filter((t) => t.id !== id);
          setTabs(remaining);
          if (activeTabId === id) {
            setActiveTabId(remaining.length > 0 ? remaining[remaining.length - 1].id : 'home');
          }
          setSelectedObjectId(null);
        }}
        onOpenFilePicker={() => openPdfInputRef.current?.click()}
        onMergeFilePicker={() => mergePdfInputRef.current?.click()}
        onImagesToPdfPicker={() => imagesToPdfInputRef.current?.click()}
        onCreateTemplate={async (tpl) => {
          const { name, bytes } = await generateTemplatePdf(tpl);
          await openNewTabFromBytes(name, bytes);
        }}
        ribbonTab={ribbonTab}
        setRibbonTab={setRibbonTab}
        activeTool={activeTool}
        setActiveTool={setActiveTool}
        activeColor={activeColor}
        setActiveColor={setActiveColor}
        activeStamp={activeStamp}
        setActiveStamp={setActiveStamp}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onZoomChange={setTabZoom}
        onFitWidth={handleFitWidth}
        onFitPage={handleFitPage}
        onViewModeChange={(vm) => updateActiveTab((t) => ({ ...t, viewMode: vm }))}
        onFilterChange={(f: ReadingFilter) => updateActiveTab((t) => ({ ...t, readingFilter: f }))}
        onToggleBionic={() => updateActiveTab((t) => ({ ...t, bionicReading: !t.bionicReading }))}
        onRotateCurrentPage={async (deg) => {
          if (!activeTab) return;
          const next = await rotatePdfPages(activeTab.pdfBytes, [activeTab.currentPage], deg);
          await replaceActivePdfBinary(next, `Rotar página ${activeTab.currentPage + 1}`);
        }}
        onInsertBlankPage={async () => {
          if (!activeTab) return;
          const next = await insertBlankPdfPage(activeTab.pdfBytes, activeTab.currentPage + 1);
          await replaceActivePdfBinary(next, 'Insertar página en blanco');
        }}
        onExtractCurrentPage={async () => {
          if (!activeTab) return;
          const extracted = await extractPdfPages(activeTab.pdfBytes, [activeTab.currentPage]);
          await openNewTabFromBytes(`Extraida_Pag_${activeTab.currentPage + 1}.pdf`, extracted);
        }}
        onDeleteCurrentPage={async () => {
          if (!activeTab) return;
          if (activeTab.pageCount <= 1) {
            showToast('El documento debe tener al menos 1 página (o cierra la pestaña con X).');
            return;
          }
          const next = await deletePdfPages(activeTab.pdfBytes, [activeTab.currentPage]);
          await replaceActivePdfBinary(next, `Eliminar página ${activeTab.currentPage + 1}`);
        }}
        onAutoDetectForms={() => {
          if (!activeTab) return;
          const detected = autoDetectFlatFormFields(activeTab.nativeTextBlocks);
          if (detected.length === 0) {
            showToast('No se detectaron etiquetas de formulario plano.');
            return;
          }
          updateActiveTab(
            (t) => ({ ...t, objects: [...t.objects, ...detected] }),
            `Auto-detectar ${detected.length} campos`
          );
          showToast(`¡${detected.length} campos interactivos AcroForm generados automáticamente!`);
        }}
        onAutoScanPii={handleAutoScanPii}
        onApplyAllRedactions={handleApplyAllRedactions}
        onOpenRightPanel={(p) => {
          if (window.innerWidth < 1024) setLeftPanel('none');
          setRightPanel(p);
        }}
        onToggleMobileLeftPanel={() => {
          setRightPanel('none');
          setLeftPanel((cur) => (cur === 'none' ? 'thumbnails' : 'none'));
        }}
        onToggleMobileRightPanel={() => {
          setLeftPanel('none');
          setRightPanel((cur) => (cur === 'none' ? 'ai' : 'none'));
        }}
        onOpenModal={(m) => setActiveModal(m)}
        onExportPdf={handleExportPdf}
        onExportWord={async () => {
          if (!activeTab) return;
          showToast('Generando documento Microsoft Word (.docx)...');
          const blob = await exportTabToWordDocx(activeTab);
          triggerBlobDownload(blob, `${activeTab.name.replace(/\.pdf$/i, '')}.docx`);
          showToast('Exportado con éxito a Word (.docx)');
        }}
        onExportExcel={() => {
          if (!activeTab) return;
          const blob = exportTablesToExcelXlsx(activeTab);
          triggerBlobDownload(blob, `${activeTab.name.replace(/\.pdf$/i, '')}.xlsx`);
          showToast('Tablas y contenido exportados a Excel (.xlsx)');
        }}
        onExportImagesZip={async () => {
          if (!activeTab) return;
          showToast('Renderizando todas las páginas a PNG de alta resolución (.zip)...');
          const zipBlob = await exportAllPagesAsImagesZip(
            activeTab.pdfBytes,
            activeTab.name.replace(/\.pdf$/i, '')
          );
          triggerBlobDownload(zipBlob, `${activeTab.name.replace(/\.pdf$/i, '')}_imagenes.zip`);
          showToast('Archivo ZIP de imágenes descargado.');
        }}
        onExportMarkdown={() => {
          if (!activeTab) return;
          const md = exportTabToMarkdown(activeTab);
          triggerBlobDownload(
            new Blob([md], { type: 'text/markdown;charset=utf-8' }),
            `${activeTab.name.replace(/\.pdf$/i, '')}.md`
          );
          showToast('Exportado a Markdown (.md)');
        }}
        onExportHtml={() => {
          if (!activeTab) return;
          const html = exportTabToHtml(activeTab);
          triggerBlobDownload(
            new Blob([html], { type: 'text/html;charset=utf-8' }),
            `${activeTab.name.replace(/\.pdf$/i, '')}.html`
          );
          showToast('Exportado a HTML (.html)');
        }}
        onToggleTts={handleToggleTts}
        isSpeaking={isSpeaking}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        onPresetScale100={() => {
          updateActiveTab((t) => ({ ...t, scaleCalibration: DEFAULT_SCALE_1_100 }));
          showToast('Calibrada escala arquitectónica 1:100 en metros (m)');
        }}
        onOpenPasswordEncrypt={() => setEncryptModalOpen(true)}
        isCollabConnected={collabConnected}
        canInstallPwa={Boolean(deferredPwaPrompt)}
        onInstallPwa={async () => {
          if (!deferredPwaPrompt) return;
          await deferredPwaPrompt.prompt();
          setDeferredPwaPrompt(null);
        }}
        uiTheme={uiTheme}
        onChangeTheme={setUiTheme}
      />

      {/* Main Content: Either Home Welcome Hub OR Active Document Workspace */}
      {isHomeActive || !activeTab ? (
        <HomeWelcomeHub
          openTabs={tabs}
          recentDocs={recentDocs}
          activeSeoRoute={activeSeoRoute}
          onNavigateSeoPath={navigateSeoPath}
          onSelectOpenTab={(id) => setActiveTabId(id)}
          onOpenRecentDoc={async (entry) => {
            const existing = tabs.find((t) => t.name === entry.name);
            if (existing) {
              setActiveTabId(existing.id);
              return;
            }
            await openNewTabFromBytes(entry.name, entry.pdfBytes);
          }}
          onRemoveRecentDoc={async (name) => {
            await removeRecentDocumentEntry(name);
            setRecentDocs(await loadRecentDocuments());
          }}
          onOpenFilePicker={() => openPdfInputRef.current?.click()}
          onQuickMergePdfsPicker={() => quickMergeInputRef.current?.click()}
          onImagesToPdfPicker={() => imagesToPdfInputRef.current?.click()}
          onCreateTemplate={async (tpl) => {
            const { name, bytes } = await generateTemplatePdf(tpl);
            await openNewTabFromBytes(name, bytes);
          }}
          onOpenMarkdownCreator={() => setActiveModal('markdown-create')}
          onLaunchQuickWorkflow={async (opts) => {
            if (tabs.length > 0 && !opts.forcePickFile) {
              const targetTab = tabs[tabs.length - 1];
              setActiveTabId(targetTab.id);
              setRibbonTab(opts.ribbon);
              if (opts.tool) setActiveTool(opts.tool);
              if (opts.modal) setActiveModal(opts.modal);
              if (opts.openEncryptModal) setEncryptModalOpen(true);
              if (opts.rightPanel) setRightPanel(opts.rightPanel);
              if (opts.autoExport === 'word') {
                showToast('Convirtiendo PDF a Microsoft Word (.docx)...');
                const blob = await exportTabToWordDocx(targetTab);
                triggerBlobDownload(blob, `${targetTab.name.replace(/\.pdf$/i, '')}.docx`);
                showToast('¡Descargado! PDF convertido a Word (.docx).');
              } else if (opts.autoExport === 'excel') {
                const blob = exportTablesToExcelXlsx(targetTab);
                triggerBlobDownload(blob, `${targetTab.name.replace(/\.pdf$/i, '')}.xlsx`);
                showToast('¡Descargado! Tablas exportadas a Excel (.xlsx).');
              } else if (opts.autoExport === 'images') {
                showToast('Convirtiendo páginas a imágenes PNG (.zip)...');
                const zipBlob = await exportAllPagesAsImagesZip(
                  targetTab.pdfBytes,
                  targetTab.name.replace(/\.pdf$/i, '')
                );
                triggerBlobDownload(zipBlob, `${targetTab.name.replace(/\.pdf$/i, '')}_imagenes.zip`);
                showToast('¡Descargado! Imágenes PNG guardadas en .zip.');
              }
            } else {
              pendingWorkflowRef.current = opts;
              showToast('Elige el PDF para iniciar esta herramienta.');
              openPdfInputRef.current?.click();
            }
          }}
          uiTheme={uiTheme}
          onChangeTheme={setUiTheme}
          isOnline={isOnline}
          canInstallPwa={Boolean(deferredPwaPrompt)}
          onInstallPwa={async () => {
            if (!deferredPwaPrompt) return;
            await deferredPwaPrompt.prompt();
            setDeferredPwaPrompt(null);
          }}
        />
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <LeftSidebar
            panel={leftPanel}
            setPanel={setLeftPanel}
            tab={activeTab}
            pdfProxy={activeProxy}
            onJumpToPage={jumpToPage}
            onMovePage={async (from, to) => {
              const order = Array.from({ length: activeTab.pageCount }).map((_, i) => i);
              const [moved] = order.splice(from, 1);
              order.splice(to, 0, moved);
              const next = await reorderPdfPages(activeTab.pdfBytes, order);
              await replaceActivePdfBinary(next, `Mover página ${from + 1} a ${to + 1}`);
            }}
            onRotatePage={async (idx) => {
              const next = await rotatePdfPages(activeTab.pdfBytes, [idx], 90);
              await replaceActivePdfBinary(next, `Rotar página ${idx + 1}`);
            }}
            onDeletePage={async (idx) => {
              const next = await deletePdfPages(activeTab.pdfBytes, [idx]);
              await replaceActivePdfBinary(next, `Eliminar página ${idx + 1}`);
            }}
            onAddBookmark={(title, pageIndex) => {
              updateActiveTab((t) => ({
                ...t,
                bookmarks: [...t.bookmarks, { id: `bm-custom-${Date.now()}`, title, pageIndex, level: 0 }],
              }));
              showToast(`Marcador añadido en Pág. ${pageIndex + 1}`);
            }}
            onAddCommentReply={(objectId, replyText) => {
              updateActiveTab(
                (t) => ({
                  ...t,
                  objects: t.objects.map((o) =>
                    o.id === objectId
                      ? {
                          ...o,
                          replies: [
                            ...(o.replies || []),
                            {
                              id: `rep-${Date.now()}`,
                              author: collabUserName,
                              text: replyText,
                              createdAt: new Date().toLocaleTimeString('es-ES', {
                                hour: '2-digit',
                                minute: '2-digit',
                              }),
                            },
                          ],
                        }
                      : o
                  ),
                }),
                'Respuesta en comentario'
              );
            }}
            onUpdateObject={(objectId, patch) => {
              updateActiveTab((t) => ({
                ...t,
                objects: t.objects.map((o) => (o.id === objectId ? { ...o, ...patch } : o)),
              }));
            }}
            onToggleLayerVisibility={(layerName) => {
              updateActiveTab((t) => {
                const layerObjs = t.objects.filter((o) => (o.layerName || 'General') === layerName);
                const currentlyAllVis = layerObjs.every((o) => o.visible !== false);
                return {
                  ...t,
                  objects: t.objects.map((o) =>
                    (o.layerName || 'General') === layerName ? { ...o, visible: !currentlyAllVis } : o
                  ),
                };
              });
            }}
            onRestoreHistoryIndex={(idx) => {
              const snap = activeTab.history[idx];
              if (!snap) return;
              updateActiveTab((t) => ({
                ...t,
                objects: snap.objects,
                nativeTextBlocks: snap.nativeTextBlocks,
                watermark: snap.watermark,
                headerFooter: snap.headerFooter,
                bates: snap.bates,
                historyIndex: idx,
              }));
              showToast(`Estado restaurado: ${snap.label}`);
            }}
          />

          {/* Center Document Viewport */}
          <main
            ref={viewportScrollRef}
            onMouseDown={(e) => {
              const el = viewportScrollRef.current;
              if (!el) return;
              if (activeTool === 'hand' || e.button === 1) {
                if (e.button === 1) e.preventDefault();
                handPanRef.current = {
                  active: true,
                  startX: e.clientX,
                  startY: e.clientY,
                  scrollL: el.scrollLeft,
                  scrollT: el.scrollTop,
                };
              }
            }}
            onMouseMove={(e) => {
              if (!handPanRef.current.active || !viewportScrollRef.current) return;
              const dx = e.clientX - handPanRef.current.startX;
              const dy = e.clientY - handPanRef.current.startY;
              viewportScrollRef.current.scrollLeft = handPanRef.current.scrollL - dx;
              viewportScrollRef.current.scrollTop = handPanRef.current.scrollT - dy;
            }}
            onMouseUp={() => {
              handPanRef.current.active = false;
            }}
            onMouseLeave={() => {
              handPanRef.current.active = false;
            }}
            className={`flex-1 overflow-auto bg-app-canvas p-2.5 sm:p-6 ${activeTool === 'hand' ? 'cursor-grab active:cursor-grabbing' : ''}`}
          >
            {activeTab.viewMode === 'reflow' ? (
              <ReflowReaderView
                tab={activeTab}
                onToggleBionic={() => updateActiveTab((t) => ({ ...t, bionicReading: !t.bionicReading }))}
                onExitReflow={() => updateActiveTab((t) => ({ ...t, viewMode: 'continuous' }))}
              />
            ) : (
              activeProxy && (
                <div
                  className={
                    activeTab.viewMode === 'two-page'
                      ? 'min-w-full w-fit mx-auto flex flex-wrap items-start justify-center gap-6'
                      : 'min-w-full w-fit mx-auto flex flex-col items-center'
                  }
                >
                  {pagesToRender.map((pIdx) => (
                    <div
                      key={pIdx}
                      ref={(el) => {
                        pageRefs.current[pIdx] = el;
                      }}
                    >
                      <PdfPageCanvas
                        pdfProxy={activeProxy}
                        pageIndex={pIdx}
                        totalPages={activeTab.pageCount}
                        zoom={activeTab.zoom}
                        readingFilter={activeTab.readingFilter}
                        activeTool={activeTool}
                        activeColor={activeColor}
                        activeStamp={activeStamp}
                        nativeBlocks={activeTab.nativeTextBlocks.filter((b) => b.pageIndex === pIdx)}
                        objects={activeTab.objects.filter((o) => o.pageIndex === pIdx)}
                        selectedObjectId={selectedObjectId}
                        onSelectObject={(id) => {
                          setSelectedObjectId(id);
                          if (id && rightPanel === 'none') setRightPanel('properties');
                        }}
                        onUpdateNativeBlock={(blockId: string, patch: Partial<NativeTextBlock>) => {
                          updateActiveTab(
                            (t) => ({
                              ...t,
                              nativeTextBlocks: t.nativeTextBlocks.map((b) =>
                                b.id === blockId ? { ...b, ...patch } : b
                              ),
                            }),
                            'Edición de texto PDF nativo'
                          );
                          if (collabSessionRef.current) {
                            collabSessionRef.current.broadcast({
                              type: 'native-text-update',
                              senderId: collabSessionRef.current.localPeerId,
                              blockId,
                              patch,
                            });
                          }
                        }}
                        onCreateNativeBlock={(newBlock: NativeTextBlock) => {
                          updateActiveTab(
                            (t) => ({
                              ...t,
                              nativeTextBlocks: [...t.nativeTextBlocks, newBlock],
                            }),
                            'Corregir zona de texto'
                          );
                        }}
                        onAddObject={(obj) => {
                          updateActiveTab((t) => ({ ...t, objects: [...t.objects, obj] }), `Añadir ${obj.kind}`);
                        }}
                        onUpdateObject={(id, patch) => {
                          updateActiveTab((t) => ({
                            ...t,
                            objects: t.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)),
                          }));
                        }}
                        onDeleteObject={(id) => {
                          updateActiveTab(
                            (t) => ({ ...t, objects: t.objects.filter((o) => o.id !== id) }),
                            'Eliminar elemento'
                          );
                          if (selectedObjectId === id) setSelectedObjectId(null);
                        }}
                        scaleCalibration={activeTab.scaleCalibration}
                        onUpdateCalibration={(cal) => {
                          updateActiveTab((t) => ({ ...t, scaleCalibration: cal }));
                          setActiveTool('measure-distance');
                          showToast(`Escala calibrada: ${cal.scaleLabel}`);
                        }}
                        onCropPage={async (pgIdx, rect) => {
                          const next = await cropPdfPageNormalized(activeTab.pdfBytes, pgIdx, rect);
                          await replaceActivePdfBinary(next, `Recortar página ${pgIdx + 1}`);
                          setActiveTool('select');
                        }}
                        onSnapshotCaptured={(dataUrl) => {
                          const a = document.createElement('a');
                          a.href = dataUrl;
                          a.download = `instantanea_pag_${pIdx + 1}.png`;
                          a.click();
                          showToast('Instantánea de área capturada y descargada (.png)');
                          setActiveTool('select');
                        }}
                        watermark={activeTab.watermark}
                        headerFooter={activeTab.headerFooter}
                        bates={activeTab.bates}
                        searchQuery={searchQuery}
                        onJumpToPage={jumpToPage}
                        pendingSignatureDataUrl={pendingSignatureUrl}
                        onConsumePendingSignature={() => {
                          setPendingSignatureUrl(null);
                          showToast('Firma electrónica estampada sobre el documento.');
                        }}
                        onRequestImageUploadAt={(pgIdx, pt) => {
                          setPendingImgTarget({ pageIndex: pgIdx, pt });
                          insertImageInputRef.current?.click();
                        }}
                        remoteCursors={activePeersArray.filter((rc) => rc.pageIndex === pIdx)}
                        onRequestOcr={() => setActiveModal('ocr')}
                        onCursorMoveNormalized={(pgIdx, pt) => {
                          if (!collabSessionRef.current) return;
                          const now = performance.now();
                          if (now - lastCursorSentRef.current < 48) return;
                          lastCursorSentRef.current = now;
                          collabSessionRef.current.broadcast({
                            type: 'cursor',
                            senderId: collabSessionRef.current.localPeerId,
                            userName: collabUserName,
                            color: collabColor,
                            pageIndex: pgIdx,
                            x: pt.x,
                            y: pt.y,
                          });
                        }}
                      />
                    </div>
                  ))}
                </div>
              )
            )}
          </main>

          {/* Right Intelligence, P2P Collab, MindMap, Tables, Security & Properties Drawer */}
          <RightPanels
            panel={rightPanel}
            setPanel={setRightPanel}
            tab={activeTab}
            selectedObject={selectedObject}
            onUpdateObject={(id, patch) => {
              updateActiveTab((t) => ({
                ...t,
                objects: t.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)),
              }));
            }}
            onDeleteObject={(id) => {
              updateActiveTab(
                (t) => ({ ...t, objects: t.objects.filter((o) => o.id !== id) }),
                'Eliminar objeto'
              );
              setSelectedObjectId(null);
            }}
            onAddObjects={(objs) => {
              updateActiveTab(
                (t) => ({ ...t, objects: [...t.objects, ...objs] }),
                `Añadir ${objs.length} marcas PII`
              );
              showToast(`${objs.length} elementos marcados.`);
            }}
            onApplyAllRedactions={handleApplyAllRedactions}
            onUpdateMetadata={(meta: PdfMetadataInfo) => updateActiveTab((t) => ({ ...t, metadata: meta }))}
            onSanitizeMetadata={() => {
              updateActiveTab(
                (t) => ({
                  ...t,
                  metadata: {
                    title: '',
                    author: '',
                    subject: '',
                    keywords: '',
                    creator: '',
                    producer: '',
                    creationDate: '',
                    modificationDate: '',
                  },
                }),
                'Sanitizar metadatos ocultos'
              );
              showToast('Metadatos limpiados de la sesión.');
            }}
            onSetCryptoSeal={(seal: CryptoSealInfo) => {
              updateActiveTab((t) => ({ ...t, cryptoSeal: seal }), 'Sello Criptográfico SHA-256');
              showToast('Documento sellado criptográficamente con ECDSA P-256 + SHA-256.');
            }}
            onUpdateTables={(tables: ExtractedTable[]) => updateActiveTab((t) => ({ ...t, extractedTables: tables }))}
            onExportExcel={(tables) => {
              const blob = exportTablesToExcelXlsx(activeTab, tables);
              triggerBlobDownload(blob, `${activeTab.name.replace(/\.pdf$/i, '')}_tablas.xlsx`);
              showToast('Exportado a Excel (.xlsx)');
            }}
            onJumpToPage={jumpToPage}
            onRunPipeline={handleRunMacroPipeline}
            collabProps={{
              isConnected: collabConnected,
              roomCode: collabRoomCode,
              statusText: collabStatus,
              userName: collabUserName,
              userColor: collabColor,
              onChangeUserName: (name) => {
                setCollabUserName(name);
                if (collabSessionRef.current) collabSessionRef.current.userName = name;
              },
              onCreateRoom: () => {
                const newCode = generateRoomCode();
                startCollabRoom(newCode, true);
                showToast(`Sala P2P ${newCode} creada. Copia el enlace para invitar.`);
              },
              onJoinRoom: (code) => {
                startCollabRoom(code, false);
              },
              onLeaveRoom: () => {
                collabSessionRef.current?.destroy();
                collabSessionRef.current = null;
                setCollabConnected(false);
                setRemotePeers({});
                setCollabStatus('Desconectado');
                showToast('Has salido de la sala P2P.');
              },
              onBroadcastMyPage: () => {
                if (!collabSessionRef.current) return;
                collabSessionRef.current.broadcast({
                  type: 'presenter-jump',
                  senderId: collabSessionRef.current.localPeerId,
                  userName: collabUserName,
                  pageIndex: activeTab.currentPage,
                });
                showToast(`Guiando a todos los participantes a la Página ${activeTab.currentPage + 1}`);
              },
              peers: activePeersArray,
              chatMessages: collabChat,
              onSendChat: (text) => {
                if (!collabSessionRef.current) return;
                const chatMsg: CollabChatMessage = {
                  id: `c-${Date.now()}`,
                  peerId: collabSessionRef.current.localPeerId,
                  userName: collabUserName,
                  color: collabColor,
                  text,
                  timestamp: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
                };
                setCollabChat((prev) => [...prev, chatMsg]);
                collabSessionRef.current.broadcast({
                  type: 'chat',
                  senderId: collabSessionRef.current.localPeerId,
                  msg: chatMsg,
                });
              },
            }}
          />
          {/* Floating Touch-Friendly Mobile Zoom Pill (always reachable above browser bottom bar) */}
          <div className="md:hidden fixed bottom-11 right-3 z-20 flex items-center gap-1 bg-app-panel/95 backdrop-blur-sm border border-app-borderstrong rounded-full px-2 py-1 shadow-lg">
            <button
              type="button"
              onClick={() => setTabZoom(activeTab.zoom - 0.15)}
              className="p-1.5 rounded-full hover:bg-app-hover text-app-text active:scale-95"
              title="Alejar"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleFitWidth}
              className="px-1.5 text-xs font-mono font-bold text-indigo-600 min-w-[44px] text-center"
              title="Ajustar al ancho de pantalla"
            >
              {Math.round(activeTab.zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setTabZoom(activeTab.zoom + 0.15)}
              className="p-1.5 rounded-full hover:bg-app-hover text-app-text active:scale-95"
              title="Acercar"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Bottom Foxit-Style Status Bar (Mobile-Safe) */}
      <footer className="h-8 sm:h-7 px-2 sm:px-3 bg-app-topbar border-t border-app-border flex items-center justify-between text-[11px] text-app-sec select-none z-30 gap-2">
        <div className="hidden sm:flex items-center gap-3 overflow-x-auto no-scrollbar">
          <span className="flex items-center gap-1 text-emerald-600 font-semibold shrink-0">
            <Lock className="w-3 h-3" /> Zero-Cloud Local
          </span>

          <span className="text-app-borderstrong">|</span>
          <span className="flex items-center gap-1 text-app-sec shrink-0">
            {isOnline ? (
              <Wifi className="w-3 h-3 text-emerald-600" />
            ) : (
              <WifiOff className="w-3 h-3 text-amber-600" />
            )}
            <span>{isOnline ? 'PWA Lista' : 'Modo Offline Activo'}</span>
          </span>

          {vaultSavedAt && (
            <>
              <span className="text-app-borderstrong hidden md:inline">|</span>
              <span className="hidden md:flex items-center gap-1 text-indigo-600 font-mono shrink-0">
                <Database className="w-3 h-3" /> Bóveda Local: {vaultSavedAt}
              </span>
            </>
          )}

          {activeTab?.cryptoSeal && (
            <>
              <span className="text-app-borderstrong hidden lg:inline">|</span>
              <span className="hidden lg:flex items-center gap-1 text-emerald-600 font-mono shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" /> SHA-256: {activeTab.cryptoSeal.sha256Hash.slice(0, 10)}...
              </span>
            </>
          )}
        </div>

        {activeTab && !isHomeActive ? (
          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={activeTab.currentPage <= 0}
                onClick={() => jumpToPage(activeTab.currentPage - 1)}
                className="p-0.5 hover:bg-app-hover rounded disabled:opacity-30"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono font-semibold text-app-text">
                Pág. {activeTab.currentPage + 1} / {activeTab.pageCount}
              </span>
              <button
                type="button"
                disabled={activeTab.currentPage >= activeTab.pageCount - 1}
                onClick={() => jumpToPage(activeTab.currentPage + 1)}
                className="p-0.5 hover:bg-app-hover rounded disabled:opacity-30"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <span className="text-app-borderstrong">|</span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTabZoom(activeTab.zoom - 0.15)}
                className="p-0.5 hover:bg-app-hover rounded text-app-sec hover:text-app-text"
                title="Alejar (Ctrl + -)"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>

              <input
                type="range"
                min={25}
                max={400}
                step={5}
                value={Math.round(activeTab.zoom * 100)}
                onChange={(e) => setTabZoom(Number(e.target.value) / 100)}
                className="hidden sm:inline-block w-20 sm:w-28 accent-indigo-600 cursor-pointer h-1.5"
                title="Deslizador de Zoom (25% - 400%)"
              />

              <button
                type="button"
                onClick={() => setTabZoom(activeTab.zoom + 0.15)}
                className="p-0.5 hover:bg-app-hover rounded text-app-sec hover:text-app-text"
                title="Acercar (Ctrl + +)"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>

              <select
                value={
                  [25, 50, 75, 100, 112, 125, 150, 200, 300, 400].includes(Math.round(activeTab.zoom * 100))
                    ? String(Math.round(activeTab.zoom * 100))
                    : 'custom'
                }
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'fit-width') handleFitWidth();
                  else if (v === 'fit-page') handleFitPage();
                  else if (v !== 'custom') setTabZoom(Number(v) / 100);
                }}
                className="bg-app-panel border border-app-border rounded px-1.5 py-0.2 font-mono text-[11px] text-app-text focus:outline-none focus:border-indigo-500"
                title="Nivel de Zoom"
              >
                {![25, 50, 75, 100, 112, 125, 150, 200, 300, 400].includes(Math.round(activeTab.zoom * 100)) && (
                  <option value="custom">{Math.round(activeTab.zoom * 100)}%</option>
                )}
                <option value="fit-width">Ajustar Ancho</option>
                <option value="fit-page">Ajustar Pág.</option>
                <option value="25">25%</option>
                <option value="50">50%</option>
                <option value="75">75%</option>
                <option value="100">100%</option>
                <option value="112">112%</option>
                <option value="125">125%</option>
                <option value="150">150%</option>
                <option value="200">200%</option>
                <option value="300">300%</option>
                <option value="400">400%</option>
              </select>
            </div>
          </div>
        ) : (
          <span className="text-[11px] text-app-muted">WICER PDF Studio · Página de Inicio</span>
        )}
      </footer>

      {/* Toast Notification Pill */}
      {toast && (
        <div className="fixed bottom-10 right-5 z-50 px-4 py-2.5 rounded-xl bg-app-panel border border-indigo-500/40 text-xs font-semibold text-app-text shadow-xl flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Password & AES-256 Encryption Modal */}
      {activeTab && (
        <PasswordEncryptModal
          isOpen={encryptModalOpen}
          docName={activeTab.name}
          onClose={() => setEncryptModalOpen(false)}
          onConfirmEncrypt={handleConfirmPasswordEncrypt}
        />
      )}

      {/* Specialized Studio Modals */}
      <StudioModals
        modal={activeModal}
        onClose={() => setActiveModal('none')}
        tab={activeTab}
        pdfProxy={activeProxy}
        onSignatureReady={(pngUrl) => {
          setPendingSignatureUrl(pngUrl);
          showToast('Haz clic sobre la página PDF para colocar tu firma.');
        }}
        onInjectOcrResult={(res: OcrPageResult) => {
          const injectedBlocks: NativeTextBlock[] = res.lines.map((ln, idx) => ({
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
            // CRITICAL: Keep isModified = false so the original PDF appearance stays 100% untouched until a user edits a specific cell!
            isModified: false,
            isDeleted: false,
          }));
          updateActiveTab(
            (t) => ({
              ...t,
              nativeTextBlocks: [
                ...t.nativeTextBlocks.filter((b) => !(b.pageIndex === res.pageIndex && b.id.startsWith('ocr-'))),
                ...injectedBlocks,
              ],
            }),
            `Capa OCR invisible (${injectedBlocks.length} bloques)`
          );
          setActiveTool('edit-native-text');
          showToast(
            `${injectedBlocks.length} bloques reconocidos sin alterar el diseño. Toca solo el dato que quieras cambiar.`
          );
        }}
        onMovePage={async (from, to) => {
          if (!activeTab) return;
          const order = Array.from({ length: activeTab.pageCount }).map((_, i) => i);
          const [moved] = order.splice(from, 1);
          order.splice(to, 0, moved);
          const next = await reorderPdfPages(activeTab.pdfBytes, order);
          await replaceActivePdfBinary(next, `Mover página ${from + 1} a ${to + 1}`);
        }}
        onRotatePage={async (idx) => {
          if (!activeTab) return;
          const next = await rotatePdfPages(activeTab.pdfBytes, [idx], 90);
          await replaceActivePdfBinary(next, `Rotar página ${idx + 1}`);
        }}
        onDeletePage={async (idx) => {
          if (!activeTab) return;
          const next = await deletePdfPages(activeTab.pdfBytes, [idx]);
          await replaceActivePdfBinary(next, `Eliminar página ${idx + 1}`);
        }}
        onExtractPages={async (indices) => {
          if (!activeTab) return;
          const extracted = await extractPdfPages(activeTab.pdfBytes, indices);
          await openNewTabFromBytes(`Division_${indices.map((i) => i + 1).join('-')}.pdf`, extracted);
        }}
        onCreateNewTabFromBytes={openNewTabFromBytes}
        onUpdateWatermarkBates={(wm, hf, bt) => {
          updateActiveTab(
            (t) => ({ ...t, watermark: wm, headerFooter: hf, bates: bt }),
            'Actualizar Marca de Agua / Bates'
          );
          showToast('Marca de agua, encabezados y numeración Bates actualizados.');
        }}
        commands={commands}
      />
    </div>
  );
};

export default App;
