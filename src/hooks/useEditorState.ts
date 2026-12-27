import { useCallback, useState } from 'react';
import type { QuickWorkflowOptions } from '../components/HomeWelcomeHub';
import type { ActiveModalType } from '../components/StudioModals';
import type { LeftPanelId, RibbonTabId, RightPanelId, StampPreset, ToolId } from '../types/pdf';

/** Lo que hay elegido y abierto en el editor: herramienta, color, paneles y ventanas. */
export function useEditorState() {
  const [ribbonTab, setRibbonTab] = useState<RibbonTabId>('home');
  const [activeTool, setActiveTool] = useState<ToolId>('select');
  const [activeColor, setActiveColor] = useState('#2563eb');
  const [activeStamp, setActiveStamp] = useState<StampPreset>('APROBADO');
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [leftPanel, setLeftPanel] = useState<LeftPanelId>(() => (window.innerWidth >= 1024 ? 'thumbnails' : 'none'));
  const [rightPanel, setRightPanel] = useState<RightPanelId>('none');
  const [activeModal, setActiveModal] = useState<ActiveModalType>('none');
  const [encryptModalOpen, setEncryptModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingSignatureUrl, setPendingSignatureUrl] = useState<string | null>(null);

  const clearSelection = useCallback(() => setSelectedObjectId(null), []);

  /** Deja el editor listo para la herramienta elegida en la portada. */
  const prepareTool = useCallback((opts: QuickWorkflowOptions) => {
    setRibbonTab(opts.ribbon);
    if (opts.tool) setActiveTool(opts.tool);
    if (opts.modal) setActiveModal(opts.modal);
    if (opts.openEncryptModal) setEncryptModalOpen(true);
    if (opts.rightPanel) setRightPanel(opts.rightPanel);
  }, []);

  return {
    ribbonTab,
    setRibbonTab,
    activeTool,
    setActiveTool,
    activeColor,
    setActiveColor,
    activeStamp,
    setActiveStamp,
    selectedObjectId,
    setSelectedObjectId,
    clearSelection,
    leftPanel,
    setLeftPanel,
    rightPanel,
    setRightPanel,
    activeModal,
    setActiveModal,
    encryptModalOpen,
    setEncryptModalOpen,
    searchQuery,
    setSearchQuery,
    pendingSignatureUrl,
    setPendingSignatureUrl,
    prepareTool,
  };
}

export type EditorState = ReturnType<typeof useEditorState>;
