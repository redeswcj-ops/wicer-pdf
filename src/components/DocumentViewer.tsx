import React, { useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { useCollabRoom } from '../hooks/useCollabRoom';
import type { EditorState } from '../hooks/useEditorState';
import type { PageOperations } from '../hooks/usePageOperations';
import type { Viewport } from '../hooks/useViewport';
import type { UpdateActiveTab } from '../hooks/useWorkspace';
import { addObjects, patchObject, patchTextBlock, removeObject } from '../services/tabEdits';
import type { DocumentTab, NormalizedPoint } from '../types/pdf';
import { PageSlot } from './pages';
import { PdfPageCanvas } from './PdfPageCanvas';
import { ReflowReaderView } from './ReflowReaderView';

interface DocumentViewerProps {
  tab: DocumentTab;
  pdfProxy: PDFDocumentProxy | null;
  editor: EditorState;
  viewport: Viewport;
  room: Pick<ReturnType<typeof useCollabRoom>, 'cursorsOnPage' | 'sendCursor'>;
  updateActiveTab: UpdateActiveTab;
  onCropPage: PageOperations['cropPage'];
  onInsertImageAt: (pageIndex: number, pt: NormalizedPoint) => void;
  showToast: (text: string) => void;
}

/** Las páginas del documento, en la vista elegida. */
export const DocumentViewer: React.FC<DocumentViewerProps> = ({
  tab,
  pdfProxy,
  editor,
  viewport,
  room,
  updateActiveTab,
  onCropPage,
  onInsertImageAt,
  showToast,
}) => {
  const { viewportScrollRef, pageRefs, jumpToPage } = viewport;
  const { activeTool, setActiveTool, activeColor, activeStamp, searchQuery } = editor;
  const { selectedObjectId, setSelectedObjectId, rightPanel, setRightPanel } = editor;
  const { pendingSignatureUrl, setPendingSignatureUrl } = editor;
  const handPanRef = useRef({ active: false, startX: 0, startY: 0, scrollL: 0, scrollT: 0 });

  const pagesToRender =
    tab.viewMode === 'single'
      ? [tab.currentPage]
      : tab.viewMode === 'two-page'
        ? [...new Set([tab.currentPage, Math.min(tab.pageCount - 1, tab.currentPage + 1)])]
        : Array.from({ length: tab.pageCount }, (_, i) => i);

  return (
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
      className={`flex-1 min-w-0 overflow-auto bg-app-canvas p-3 pb-32 md:px-6 md:pt-[5.5rem] md:pb-20 ${activeTool === 'hand' ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      {tab.viewMode === 'reflow' ? (
        <ReflowReaderView
          tab={tab}
          onToggleBionic={() => updateActiveTab((t) => ({ ...t, bionicReading: !t.bionicReading }))}
          onExitReflow={() => updateActiveTab((t) => ({ ...t, viewMode: 'continuous' }))}
        />
      ) : (
        pdfProxy && (
          <div
            className={
              tab.viewMode === 'two-page'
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
                <PageSlot pdfProxy={pdfProxy} pageIndex={pIdx} zoom={tab.zoom} scrollRef={viewportScrollRef}>
                  {() => (
                    <PdfPageCanvas
                      pdfProxy={pdfProxy}
                      pageIndex={pIdx}
                      totalPages={tab.pageCount}
                      zoom={tab.zoom}
                      readingFilter={tab.readingFilter}
                      activeTool={activeTool}
                      activeColor={activeColor}
                      activeStamp={activeStamp}
                      nativeBlocks={tab.nativeTextBlocks.filter((b) => b.pageIndex === pIdx)}
                      objects={tab.objects.filter((o) => o.pageIndex === pIdx)}
                      selectedObjectId={selectedObjectId}
                      onSelectObject={(id) => {
                        setSelectedObjectId(id);
                        if (window.innerWidth < 1024) return;
                        if (id && rightPanel === 'none') setRightPanel('properties');
                        if (!id && rightPanel === 'properties') setRightPanel('none');
                      }}
                      onUpdateNativeBlock={(id, patch) => updateActiveTab(patchTextBlock(id, patch), 'Edición de texto PDF nativo')}
                      onCreateNativeBlock={(block) =>
                        updateActiveTab((t) => ({ ...t, nativeTextBlocks: [...t.nativeTextBlocks, block] }), 'Corregir zona de texto')
                      }
                      onAddObject={(obj) => updateActiveTab(addObjects(obj), `Añadir ${obj.kind}`)}
                      onUpdateObject={(id, patch) => updateActiveTab(patchObject(id, patch))}
                      onDeleteObject={(id) => {
                        updateActiveTab(removeObject(id), 'Eliminar elemento');
                        if (selectedObjectId === id) setSelectedObjectId(null);
                      }}
                      scaleCalibration={tab.scaleCalibration}
                      onUpdateCalibration={(cal) => {
                        updateActiveTab((t) => ({ ...t, scaleCalibration: cal }));
                        setActiveTool('measure-distance');
                        showToast(`Escala calibrada: ${cal.scaleLabel}`);
                      }}
                      onCropPage={async (pgIdx, rect) => {
                        if (await onCropPage(pgIdx, rect)) setActiveTool('select');
                      }}
                      onSnapshotCaptured={(dataUrl) => {
                        const a = document.createElement('a');
                        a.href = dataUrl;
                        a.download = `instantanea_pag_${pIdx + 1}.png`;
                        a.click();
                        showToast('Instantánea de área capturada y descargada (.png)');
                        setActiveTool('select');
                      }}
                      watermark={tab.watermark}
                      headerFooter={tab.headerFooter}
                      bates={tab.bates}
                      searchQuery={searchQuery}
                      onJumpToPage={jumpToPage}
                      pendingSignatureDataUrl={pendingSignatureUrl}
                      onConsumePendingSignature={() => {
                        setPendingSignatureUrl(null);
                        showToast('Firma añadida al documento.');
                      }}
                      onRequestImageUploadAt={onInsertImageAt}
                      remoteCursors={room.cursorsOnPage(tab.id, pIdx)}
                      onCursorMoveNormalized={(pgIdx, pt) => room.sendCursor(pgIdx, pt.x, pt.y)}
                    />
                  )}
                </PageSlot>
              </div>
            ))}
          </div>
        )
      )}
    </main>
  );
};
