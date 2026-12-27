import React, { useCallback, useRef } from 'react';
import { buildCommands } from './components/commands';
import { DialogHost } from './components/dialogs';
import { DocumentViewer } from './components/DocumentViewer';
import { DropZone } from './components/DropZone';
import { EditorNotice } from './components/EditorNotice';
import { FileInputs, type FilePickers } from './components/FileInputs';
import { HomeWelcomeHub } from './components/HomeWelcomeHub';
import { LeftSidebar } from './components/LeftSidebar';
import { PasswordEncryptModal } from './components/PasswordEncryptModal';
import {
  type EditorChromeProps,
  MobileBar,
  RibbonToolbar,
  ToolStrip,
  ViewControls,
} from './components/RibbonToolbar';
import { RightPanels } from './components/RightPanels';
import { RoomNotices } from './components/RoomNotices';
import { StudioModals } from './components/StudioModals';
import { Logo } from './components/ui';
import { useCollabRoom } from './hooks/useCollabRoom';
import { useDocumentReader } from './hooks/useDocumentReader';
import { useDocumentTools } from './hooks/useDocumentTools';
import { useEditorState } from './hooks/useEditorState';
import { useExports } from './hooks/useExports';
import { useOpenDocuments } from './hooks/useOpenDocuments';
import { usePageOperations } from './hooks/usePageOperations';
import { useLaunchedFiles, usePwa } from './hooks/usePwa';
import { useReadAloud } from './hooks/useReadAloud';
import { useRecentDocs } from './hooks/useRecentDocs';
import { useSeoPath } from './hooks/useSeoPath';
import { useShortcuts } from './hooks/useShortcuts';
import { useTheme } from './hooks/useTheme';
import { useToast } from './hooks/useToast';
import { useViewport } from './hooks/useViewport';
import { useSavedWorkspace, useWorkspace } from './hooks/useWorkspace';
import { DEFAULT_SCALE_1_100 } from './services/documentDefaults';
import {
  addBookmark,
  addObjects,
  addReply,
  clearMetadata,
  ocrTextBlocks,
  patchObject,
  removeObject,
  replaceOcrText,
  toggleLayer,
} from './services/tabEdits';
import { goToStep } from './services/tabHistory';
import { generateTemplatePdf } from './services/templates';

/** Une las piezas: el estado vive en los hooks y cada zona de la pantalla en su componente. */
export const App: React.FC = () => {
  const [uiTheme, setUiTheme] = useTheme();
  const { toast, showToast, runSafely } = useToast();
  const { isOnline, canInstallPwa, installPwa } = usePwa();
  const editor = useEditorState();
  const { setRibbonTab, setActiveTool, setActiveModal, setEncryptModalOpen, setPendingSignatureUrl } = editor;
  const { ribbonTab, selectedObjectId, setSelectedObjectId, clearSelection } = editor;
  const { leftPanel, setLeftPanel, rightPanel, setRightPanel } = editor;

  const workspace = useWorkspace();
  const { tabs, setTabs, activeTabId, setActiveTabId, isHomeActive, activeTab, activeTabRef, updateActiveTab } =
    workspace;
  const goHome = useCallback(() => setActiveTabId('home'), [setActiveTabId]);
  const { activeSeoRoute, navigateSeoPath } = useSeoPath(goHome);

  const pageOpBusyRef = useRef(false);
  const { ensureProxy, activeProxy, withFullText, waitForText } = useDocumentReader({
    workspace,
    pageOpBusyRef,
    showToast,
    runSafely,
  });
  const viewport = useViewport(workspace, ensureProxy);
  const { jumpToPage, setTabZoom, handleFitWidth, handleFitPage } = viewport;

  const recent = useRecentDocs(showToast);
  const isInitializing = useSavedWorkspace({
    workspace,
    setRecentDocs: recent.setRecentDocs,
    ensureProxy,
    showToast,
  });
  const { exportAs, handleExportPdf, handleConfirmPasswordEncrypt, exportTables } = useExports({
    activeTab,
    waitForText,
    showToast,
    runSafely,
  });
  const { openNewTabFromBytes, openSharedDocument, extractPagesToNewTab, prepareNextDocument } = useOpenDocuments({
    workspace,
    editor,
    ensureProxy,
    addRecent: recent.addRecent,
    exportAs,
    showToast,
    runSafely,
  });
  useLaunchedFiles(openNewTabFromBytes);

  const room = useCollabRoom({
    tabs,
    setTabs,
    activeTabId,
    setActiveTabId,
    activeTabRef,
    isReady: !isInitializing,
    withFullText,
    openSharedDocument,
    jumpToPage,
    showToast,
    onEnter: () => setRightPanel('collab'),
  });
  const locksPagesRef = useRef(room.locksPages);
  locksPagesRef.current = room.locksPages;
  const roomLocksPages = useCallback(() => locksPagesRef.current(), []);

  const pages = usePageOperations({
    workspace,
    pageOpBusyRef,
    roomLocksPages,
    ensureProxy,
    waitForText,
    clearSelection,
    showToast,
    runSafely,
  });
  const tools = useDocumentTools({
    workspace,
    waitForText,
    jumpToPage,
    openSecurityPanel: () => setRightPanel('security'),
    showToast,
  });
  const { isSpeaking, toggleReadAloud } = useReadAloud(activeTab, showToast);
  const pickersRef = useRef<FilePickers | null>(null);

  useShortcuts({
    currentTab: () => activeTabRef.current,
    toggleCommands: () => setActiveModal((m) => (m === 'command' ? 'none' : 'command')),
    exportPdf: () => void handleExportPdf(),
    setZoom: setTabZoom,
    undo: pages.handleUndo,
    redo: pages.handleRedo,
    deleteSelected: selectedObjectId
      ? () => {
          updateActiveTab(removeObject(selectedObjectId), 'Eliminar objeto');
          clearSelection();
        }
      : null,
    cancel: () => {
      setActiveModal('none');
      setEncryptModalOpen(false);
      setPendingSignatureUrl(null);
    },
  });

  if (isInitializing) {
    return (
      <div className="h-screen w-screen bg-app-canvas flex flex-col items-center justify-center gap-3 text-app-text">
        <Logo className="w-12 h-12 animate-pulse" />
        <div className="text-sm text-app-sec">Abriendo WICER PDF…</div>
      </div>
    );
  }

  const createFromTemplate = async (template: Parameters<typeof generateTemplatePdf>[0]) => {
    const { name, bytes } = await generateTemplatePdf(template);
    await openNewTabFromBytes(name, bytes);
  };

  const selectTab = (id: string) => {
    setActiveTabId(id);
    clearSelection();
  };

  const closeTab = (id: string) => {
    const remaining = tabs.filter((t) => t.id !== id);
    setTabs(remaining);
    if (activeTabId === id) {
      setActiveTabId(remaining.length > 0 ? remaining[remaining.length - 1].id : 'home');
    }
    clearSelection();
  };

  const selectedObject = activeTab?.objects.find((o) => o.id === selectedObjectId) ?? null;

  const chrome: EditorChromeProps | null = activeTab && {
    tabs,
    activeTab,
    onSelectHome: () => selectTab('home'),
    onSelectDocTab: selectTab,
    onCloseDocTab: closeTab,
    onOpenFilePicker: () => pickersRef.current?.openPdfs(),
    onMergeFilePicker: () => pickersRef.current?.mergeIntoActive(),
    onImagesToPdfPicker: () => pickersRef.current?.imagesToPdf(),
    onCreateTemplate: createFromTemplate,
    ribbonTab,
    setRibbonTab,
    activeTool: editor.activeTool,
    setActiveTool,
    activeColor: editor.activeColor,
    setActiveColor: editor.setActiveColor,
    activeStamp: editor.activeStamp,
    setActiveStamp: editor.setActiveStamp,
    onUndo: pages.handleUndo,
    onRedo: pages.handleRedo,
    onZoomChange: setTabZoom,
    onFitWidth: handleFitWidth,
    onFitPage: handleFitPage,
    onJumpToPage: jumpToPage,
    onViewModeChange: (viewMode) => updateActiveTab((t) => ({ ...t, viewMode })),
    onFilterChange: (readingFilter) => updateActiveTab((t) => ({ ...t, readingFilter })),
    onToggleBionic: () => updateActiveTab((t) => ({ ...t, bionicReading: !t.bionicReading })),
    onRotateCurrentPage: (deg) => void pages.rotatePage(activeTab.currentPage, deg),
    onInsertBlankPage: () => void pages.insertBlankPage(),
    onExtractCurrentPage: () =>
      void extractPagesToNewTab([activeTab.currentPage], `Extraida_Pag_${activeTab.currentPage + 1}.pdf`),
    onDeleteCurrentPage: () => void pages.deletePage(activeTab.currentPage),
    onAutoDetectForms: tools.detectFormFields,
    onAutoScanPii: tools.markPersonalData,
    onApplyAllRedactions: tools.applyAllRedactions,
    onOpenRightPanel: (panel) => {
      if (window.innerWidth < 1024) setLeftPanel('none');
      setRightPanel(panel);
    },
    isLeftPanelOpen: leftPanel !== 'none',
    onToggleLeftPanel: () => {
      if (window.innerWidth < 1024) setRightPanel('none');
      setLeftPanel((cur) => (cur === 'none' ? 'thumbnails' : 'none'));
    },
    onOpenModal: setActiveModal,
    onExportPdf: handleExportPdf,
    onExportWord: () => void exportAs(activeTab, 'word'),
    onExportExcel: () => void exportAs(activeTab, 'excel'),
    onExportImagesZip: () => void exportAs(activeTab, 'images'),
    onExportMarkdown: () => void exportAs(activeTab, 'markdown'),
    onExportHtml: () => void exportAs(activeTab, 'html'),
    onToggleTts: toggleReadAloud,
    isSpeaking,
    searchQuery: editor.searchQuery,
    setSearchQuery: editor.setSearchQuery,
    onPresetScale100: () => {
      updateActiveTab((t) => ({ ...t, scaleCalibration: DEFAULT_SCALE_1_100 }));
      showToast('Escala 1:100 en metros.');
    },
    onOpenPasswordEncrypt: () => setEncryptModalOpen(true),
    isCollabConnected: room.panel.stage === 'in',
    canInstallPwa,
    onInstallPwa: installPwa,
    uiTheme,
    onChangeTheme: setUiTheme,
  };

  return (
    <DropZone openNewTab={openNewTabFromBytes} runSafely={runSafely}>
      <FileInputs
        ref={pickersRef}
        pageRefs={viewport.pageRefs}
        openNewTab={openNewTabFromBytes}
        onMergeIntoActive={pages.mergeIntoActive}
        onJoined={() => setRibbonTab('organize')}
        onInsertImage={(image) => {
          updateActiveTab(addObjects(image), 'Insertar imagen');
          setSelectedObjectId(image.id);
          setActiveTool('select');
        }}
        showToast={showToast}
        runSafely={runSafely}
      />

      {chrome && <RibbonToolbar {...chrome} />}

      {isHomeActive || !activeTab ? (
        <HomeWelcomeHub
          openTabs={tabs}
          recentDocs={recent.recentDocs}
          activeSeoRoute={activeSeoRoute}
          onNavigateSeoPath={navigateSeoPath}
          onSelectOpenTab={setActiveTabId}
          onOpenRecentDoc={async (entry) => {
            const existing = tabs.find((t) => t.name === entry.name);
            if (existing) setActiveTabId(existing.id);
            else await openNewTabFromBytes(entry.name, entry.pdfBytes);
          }}
          onRemoveRecentDoc={recent.removeRecent}
          keepLockedRecents={recent.keepLockedRecents}
          onChangeKeepLockedRecents={(keep) => void recent.changeKeepLockedRecents(keep)}
          onOpenFilePicker={() => pickersRef.current?.openPdfs()}
          onQuickMergePdfsPicker={() => pickersRef.current?.joinPdfs()}
          onImagesToPdfPicker={() => pickersRef.current?.imagesToPdf()}
          onCreateTemplate={createFromTemplate}
          onOpenMarkdownCreator={() => setActiveModal('markdown-create')}
          onLaunchQuickWorkflow={async (opts) => {
            if (tabs.length > 0 && !opts.forcePickFile) {
              const target = tabs[tabs.length - 1];
              setActiveTabId(target.id);
              editor.prepareTool(opts);
              if (opts.autoExport) await exportAs(target, opts.autoExport);
            } else {
              prepareNextDocument(opts);
              showToast('Elige el PDF para iniciar esta herramienta.');
              pickersRef.current?.openPdfs();
            }
          }}
          uiTheme={uiTheme}
          onChangeTheme={setUiTheme}
          isOnline={isOnline}
          canInstallPwa={canInstallPwa}
          onInstallPwa={installPwa}
        />
      ) : (
        <div className="relative flex-1 flex min-h-0 overflow-hidden">
          <LeftSidebar
            panel={leftPanel}
            setPanel={setLeftPanel}
            tab={activeTab}
            pdfProxy={activeProxy}
            onJumpToPage={jumpToPage}
            onMovePage={(from, to) => void pages.movePage(from, to)}
            onRotatePage={(idx) => void pages.rotatePage(idx, 90)}
            onDeletePage={(idx) => void pages.deletePage(idx)}
            onAddBookmark={(title, pageIndex) => {
              updateActiveTab(addBookmark(title, pageIndex));
              showToast(`Marcador añadido en Pág. ${pageIndex + 1}`);
            }}
            onAddCommentReply={(objectId, text) =>
              updateActiveTab(addReply(objectId, room.panel.userName, text), 'Respuesta en comentario')
            }
            onUpdateObject={(id, patch) => updateActiveTab(patchObject(id, patch))}
            onToggleLayerVisibility={(layerName) => updateActiveTab(toggleLayer(layerName))}
            onRestoreHistoryIndex={(idx) => void pages.stepHistory((t) => goToStep(t, idx), 'Estado restaurado')}
          />

          <div className="relative flex-1 min-w-0 flex">
            <DocumentViewer
              tab={activeTab}
              pdfProxy={activeProxy}
              editor={editor}
              viewport={viewport}
              room={room}
              updateActiveTab={updateActiveTab}
              onCropPage={pages.cropPage}
              onInsertImageAt={(pageIndex, pt) => pickersRef.current?.insertImageAt(pageIndex, pt)}
              showToast={showToast}
            />
            <div className="absolute inset-x-0 top-3 z-20 px-3 flex flex-col items-center gap-2 pointer-events-none">
              {chrome && (
                <div className="hidden md:flex max-w-full">
                  <ToolStrip {...chrome} />
                </div>
              )}
              <EditorNotice tab={activeTab} editor={editor} />
            </div>
            <div className="absolute inset-x-0 bottom-3 z-20 px-2 flex flex-col items-center gap-2 pointer-events-none">
              {activeTab.textPendingFrom !== undefined && (
                <p role="status" className="floating rounded-full px-3 py-1.5 text-xs text-app-sec tabular-nums">
                  Leyendo el texto: página {activeTab.textPendingFrom} de {activeTab.pageCount}
                </p>
              )}
              {chrome && <ViewControls {...chrome} />}
              {selectedObject && rightPanel === 'none' && (
                <button
                  type="button"
                  onClick={() => setRightPanel('properties')}
                  className="lg:hidden floating btn rounded-full pointer-events-auto"
                >
                  Ajustar elemento
                </button>
              )}
              {chrome && ribbonTab !== 'home' && (
                <div className="md:hidden flex max-w-full">
                  <ToolStrip {...chrome} />
                </div>
              )}
            </div>
          </div>

          <RightPanels
            panel={rightPanel}
            setPanel={setRightPanel}
            tab={activeTab}
            selectedObject={selectedObject}
            onUpdateObject={(id, patch) => updateActiveTab(patchObject(id, patch))}
            onDeleteObject={(id) => {
              updateActiveTab(removeObject(id), 'Eliminar objeto');
              clearSelection();
            }}
            onAddObjects={(objects) => {
              updateActiveTab(addObjects(...objects), `Añadir ${objects.length} marcas de censura`);
              showToast(`${objects.length} elementos marcados.`);
            }}
            onApplyAllRedactions={tools.applyAllRedactions}
            onUpdateMetadata={(metadata) => updateActiveTab((t) => ({ ...t, metadata }))}
            onSanitizeMetadata={() => {
              updateActiveTab(clearMetadata, 'Sanitizar metadatos ocultos');
              showToast('Datos internos borrados.');
            }}
            onDownloadPdf={handleExportPdf}
            onUpdateTables={(extractedTables) => updateActiveTab((t) => ({ ...t, extractedTables }))}
            onExportExcel={(tables) => void exportTables(tables)}
            onJumpToPage={jumpToPage}
            onRunPipeline={tools.runMacro}
            collabProps={room.panel}
          />
        </div>
      )}

      {chrome && <MobileBar {...chrome} />}

      <div
        role="status"
        aria-live="polite"
        className="fixed inset-x-4 bottom-32 md:bottom-20 z-[70] flex justify-center pointer-events-none"
      >
        {toast && (
          <div className="floating anim-rise max-w-md px-4 py-2.5 rounded-xl text-sm text-app-text text-center">{toast}</div>
        )}
      </div>

      {activeTab && (
        <PasswordEncryptModal
          isOpen={editor.encryptModalOpen}
          docName={activeTab.name}
          onClose={() => setEncryptModalOpen(false)}
          onConfirmEncrypt={handleConfirmPasswordEncrypt}
        />
      )}

      <StudioModals
        modal={editor.activeModal}
        onClose={() => setActiveModal('none')}
        tab={activeTab}
        pdfProxy={activeProxy}
        onSignatureReady={setPendingSignatureUrl}
        onInjectOcrResult={(res) => {
          const blocks = ocrTextBlocks(res);
          updateActiveTab(replaceOcrText(res.pageIndex, blocks), `Capa OCR invisible (${blocks.length} bloques)`);
          setActiveTool('edit-native-text');
          showToast(`${blocks.length} bloques reconocidos sin alterar el diseño. Toca solo el dato que quieras cambiar.`);
        }}
        onMovePage={(from, to) => void pages.movePage(from, to)}
        onRotatePage={(idx) => void pages.rotatePage(idx, 90)}
        onDeletePage={(idx) => void pages.deletePage(idx)}
        onExtractPages={(indices) =>
          void extractPagesToNewTab(indices, `Division_${indices.map((i) => i + 1).join('-')}.pdf`)
        }
        onCreateNewTabFromBytes={openNewTabFromBytes}
        onUpdateWatermarkBates={(watermark, headerFooter, bates) => {
          updateActiveTab((t) => ({ ...t, watermark, headerFooter, bates }), 'Actualizar Marca de Agua / Bates');
          showToast('Marca de agua, encabezados y numeración actualizados.');
        }}
        commands={buildCommands({
          hasDocument: Boolean(activeTab),
          editor,
          recent,
          goHome,
          setTheme: setUiTheme,
          markPersonalData: tools.markPersonalData,
          showToast,
        })}
      />

      <RoomNotices {...room.notices} />
      <DialogHost />
    </DropZone>
  );
};

export default App;
