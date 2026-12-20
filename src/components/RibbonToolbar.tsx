import React from 'react';
import {
  BookOpen,
  Bot,
  Camera,
  CheckSquare,
  Cloud,
  Crop,
  Download,
  Eraser,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  FileStack,
  FileText,
  FolderOpen,
  FormInput,
  GitCompare,
  Hand,
  Hash,
  Highlighter,
  Home,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Link2,
  ListChecks,
  Lock,
  Maximize2,
  MessageSquare,
  Minus,
  MonitorDown,
  MousePointer,
  Network,
  Palette,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  ScanText,
  Scissors,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Stamp,
  Strikethrough,
  Table2,
  Trash2,
  Type,
  Underline,
  Undo2,
  Users,
  Volume2,
  Wand2,
  Workflow,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DocumentTab,
  ReadingFilter,
  RibbonTabId,
  RightPanelId,
  StampPreset,
  ToolId,
  UiTheme,
} from '../types/pdf';

interface RibbonToolbarProps {
  tabs: DocumentTab[];
  activeTab: DocumentTab | null; // null when viewing Home Hub!
  isHomeActive: boolean;
  onSelectHome: () => void;
  onSelectDocTab: (id: string) => void;
  onCloseDocTab: (id: string) => void;
  onOpenFilePicker: () => void;
  onMergeFilePicker: () => void;
  onImagesToPdfPicker: () => void;
  onCreateTemplate: (tpl: 'blank' | 'invoice' | 'nda' | 'grid') => void;
  ribbonTab: RibbonTabId;
  setRibbonTab: (t: RibbonTabId) => void;
  activeTool: ToolId;
  setActiveTool: (t: ToolId) => void;
  activeColor: string;
  setActiveColor: (c: string) => void;
  activeStamp: StampPreset;
  setActiveStamp: (s: StampPreset) => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomChange: (nextZoom: number) => void;
  onFitWidth: () => void;
  onFitPage: () => void;
  onViewModeChange: (vm: DocumentTab['viewMode']) => void;
  onFilterChange: (f: ReadingFilter) => void;
  onToggleBionic: () => void;
  onRotateCurrentPage: (deg: 90 | -90) => void;
  onInsertBlankPage: () => void;
  onExtractCurrentPage: () => void;
  onDeleteCurrentPage: () => void;
  onAutoDetectForms: () => void;
  onAutoScanPii: () => void;
  onApplyAllRedactions: () => void;
  onOpenRightPanel: (panel: RightPanelId) => void;
  onToggleMobileLeftPanel: () => void;
  onToggleMobileRightPanel: () => void;
  onOpenModal: (
    modal:
      | 'signature'
      | 'compare'
      | 'ocr'
      | 'rsvp'
      | 'organizer'
      | 'command'
      | 'markdown-create'
      | 'watermark-bates'
  ) => void;
  onExportPdf: (opts?: { flattenForms?: boolean; sanitizeMetadata?: boolean; burnPermanentRedactions?: boolean }) => void;
  onExportWord: () => void;
  onExportExcel: () => void;
  onExportImagesZip: () => void;
  onExportMarkdown: () => void;
  onExportHtml: () => void;
  onToggleTts: () => void;
  isSpeaking: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  onPresetScale100: () => void;
  onOpenPasswordEncrypt: () => void;
  isCollabConnected: boolean;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  uiTheme: UiTheme;
  onChangeTheme: (t: UiTheme) => void;
}

const RIBBON_TABS: Array<{ id: RibbonTabId; label: string; highlight?: boolean }> = [
  { id: 'home', label: 'Vista y Lectura' },
  { id: 'edit', label: 'Editar' },
  { id: 'comment', label: 'Comentar' },
  { id: 'organize', label: 'Organizar' },
  { id: 'forms', label: 'Formularios' },
  { id: 'protect', label: 'Proteger y Firmar' },
  { id: 'convert', label: 'Convertir y OCR' },
  { id: 'measure', label: 'Medir / AEC' },
  { id: 'ai', label: 'IA & Más Allá', highlight: true },
];

const STAMP_OPTIONS: StampPreset[] = [
  'APROBADO',
  'CONFIDENCIAL',
  'BORRADOR',
  'URGENTE',
  'PAGADO',
  'FIRMAR AQUÍ',
  'REVISADO',
  'COPIA CONTROLADA',
];

export const RibbonToolbar: React.FC<RibbonToolbarProps> = ({
  tabs,
  activeTab,
  isHomeActive,
  onSelectHome,
  onSelectDocTab,
  onCloseDocTab,
  onOpenFilePicker,
  onMergeFilePicker,
  onImagesToPdfPicker,
  onCreateTemplate,
  ribbonTab,
  setRibbonTab,
  activeTool,
  setActiveTool,
  activeColor,
  setActiveColor,
  activeStamp,
  setActiveStamp,
  onUndo,
  onRedo,
  onZoomChange,
  onFitWidth,
  onFitPage,
  onViewModeChange,
  onFilterChange,
  onToggleBionic,
  onRotateCurrentPage,
  onInsertBlankPage,
  onExtractCurrentPage,
  onDeleteCurrentPage,
  onAutoDetectForms,
  onAutoScanPii,
  onApplyAllRedactions,
  onOpenRightPanel,
  onToggleMobileLeftPanel,
  onToggleMobileRightPanel,
  onOpenModal,
  onExportPdf,
  onExportWord,
  onExportExcel,
  onExportImagesZip,
  onExportMarkdown,
  onExportHtml,
  onToggleTts,
  isSpeaking,
  searchQuery,
  setSearchQuery,
  onPresetScale100,
  onOpenPasswordEncrypt,
  isCollabConnected,
  canInstallPwa,
  onInstallPwa,
  uiTheme,
  onChangeTheme,
}) => {
  const canUndo = activeTab ? activeTab.historyIndex > 0 : false;
  const canRedo = activeTab ? activeTab.historyIndex < activeTab.history.length - 1 : false;

  const ToolBtn: React.FC<{
    tool?: ToolId;
    active?: boolean;
    onClick?: () => void;
    icon: React.ReactNode;
    label: string;
    badge?: string;
    danger?: boolean;
    accent?: boolean;
  }> = ({ tool, active, onClick, icon, label, badge, danger, accent }) => {
    const isSelected = active ?? (tool ? activeTool === tool : false);
    return (
      <button
        type="button"
        onClick={() => {
          if (tool) setActiveTool(tool);
          onClick?.();
        }}
        className={`relative flex flex-col items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-all shrink-0 ${
          isSelected
            ? 'bg-indigo-600 text-white shadow-xs'
            : accent
              ? 'bg-indigo-500/12 text-indigo-600 hover:bg-indigo-500/20 border border-indigo-500/25'
              : danger
                ? 'bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 border border-rose-500/25'
                : 'text-app-sec hover:bg-app-hover hover:text-app-text'
        }`}
      >
        {badge && (
          <span className="absolute -top-1 -right-1 px-1 py-0.2 text-[9px] font-bold rounded bg-amber-500 text-slate-950">
            {badge}
          </span>
        )}
        {icon}
        <span className="whitespace-nowrap">{label}</span>
      </button>
    );
  };

  const Divider = () => <div className="h-9 w-px bg-app-border mx-1 shrink-0" />;

  return (
    <header className="bg-app-panel border-b border-app-border select-none z-30 shadow-2xs">
      {/* Top Bar: Brand + Inicio Tab + Open Document Tabs + Quick Global Controls (Mobile-Safe!) */}
      <div className="flex items-center justify-between px-2 sm:px-3 pt-1.5 pb-1 bg-app-topbar border-b border-app-border gap-1.5 sm:gap-2">
        <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={onSelectHome}
            className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg bg-gradient-to-r from-indigo-600 to-teal-600 text-white font-bold text-xs tracking-wide shrink-0 shadow-xs hover:opacity-95 transition-opacity"
            title="Ir a la Página de Inicio de WICER PDF"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">WICER PDF</span>
            <span className="sm:hidden">WICER</span>
          </button>

          {/* Persistent Inicio Tab */}
          <button
            type="button"
            onClick={onSelectHome}
            className={`flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-t-lg text-xs border-t border-x transition-colors shrink-0 ${
              isHomeActive
                ? 'bg-app-panel text-indigo-600 border-app-border font-bold'
                : 'bg-transparent text-app-sec border-transparent hover:bg-app-hover hover:text-app-text font-medium'
            }`}
            title="Página de Inicio"
          >
            <Home className="w-3.5 h-3.5" />
            <span className="hidden xs:inline sm:inline">Inicio</span>
          </button>

          {/* Open Document Multi-Tabs (ALL closeable, even the last one!) */}
          <div className="flex items-center gap-1 shrink-0 py-0.5">
            {tabs.map((t) => {
              const isAct = !isHomeActive && activeTab?.id === t.id;
              return (
                <div
                  key={t.id}
                  onClick={() => onSelectDocTab(t.id)}
                  className={`group flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-t-lg text-xs cursor-pointer border-t border-x transition-colors max-w-[125px] sm:max-w-[215px] ${
                    isAct
                      ? 'bg-app-panel text-app-text border-app-border font-semibold shadow-2xs'
                      : 'bg-app-card/60 text-app-sec border-transparent hover:bg-app-hover hover:text-app-text'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span className="truncate">{t.name}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseDocTab(t.id);
                    }}
                    className="p-0.5 rounded opacity-70 hover:opacity-100 hover:bg-rose-500/15 hover:text-rose-600 transition-colors shrink-0"
                    title="Cerrar documento"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              onClick={onOpenFilePicker}
              className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-app-sec hover:bg-app-hover hover:text-app-text shrink-0 font-medium"
              title="Abrir PDF local"
            >
              <FolderOpen className="w-3.5 h-3.5 text-indigo-600" />
              <span className="hidden sm:inline">Abrir</span>
            </button>

            <button
              type="button"
              onClick={() => onCreateTemplate('blank')}
              className="hidden sm:flex items-center gap-1 px-2 py-1 rounded-md text-xs text-app-sec hover:bg-app-hover hover:text-app-text shrink-0 font-medium"
              title="Crear PDF en blanco"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Nuevo</span>
            </button>
          </div>
        </div>

        {/* Right Global Controls: Compact on Mobile, Full on Desktop */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Mobile Quick Drawer Buttons (Pages & AI) when viewing a PDF */}
          {activeTab && !isHomeActive && (
            <div className="flex lg:hidden items-center gap-1">
              <button
                type="button"
                onClick={onToggleMobileLeftPanel}
                className="p-1.5 rounded-md bg-app-panel border border-app-border text-app-sec hover:text-app-text"
                title="Abrir/Cerrar Páginas y Marcadores"
              >
                <FileStack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleMobileRightPanel}
                className="p-1.5 rounded-md bg-app-panel border border-app-border text-indigo-600"
                title="Abrir/Cerrar Panel IA, Tablas y P2P"
              >
                <Bot className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Theme Switcher: Icon cycle on mobile, Select dropdown on md+ */}
          <button
            type="button"
            onClick={() =>
              onChangeTheme(uiTheme === 'daylight' ? 'sand' : uiTheme === 'sand' ? 'twilight' : 'daylight')
            }
            className="md:hidden p-1.5 rounded-md bg-app-panel border border-app-border text-indigo-600"
            title="Cambiar tema de color"
          >
            <Palette className="w-3.5 h-3.5" />
          </button>

          <div className="hidden md:flex items-center gap-1 bg-app-panel border border-app-border rounded-md px-1.5 py-0.5">
            <Palette className="w-3.5 h-3.5 text-indigo-600" />
            <select
              value={uiTheme}
              onChange={(e) => onChangeTheme(e.target.value as UiTheme)}
              className="bg-transparent text-[11px] font-medium text-app-text focus:outline-none cursor-pointer"
              title="Cambiar ambiente de color"
            >
              <option value="daylight" className="bg-white text-slate-900">Claro Zafiro</option>
              <option value="sand" className="bg-stone-100 text-stone-900">Crema Cálido</option>
              <option value="twilight" className="bg-slate-800 text-slate-100">Oscuro Suave</option>
            </select>
          </div>

          {activeTab && !isHomeActive && (
            <>
              <button
                type="button"
                disabled={!canUndo}
                onClick={onUndo}
                className="hidden sm:inline-flex p-1.5 rounded-md text-app-sec hover:bg-app-hover hover:text-app-text disabled:opacity-30"
                title="Deshacer (Ctrl+Z)"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!canRedo}
                onClick={onRedo}
                className="hidden sm:inline-flex p-1.5 rounded-md text-app-sec hover:bg-app-hover hover:text-app-text disabled:opacity-30"
                title="Rehacer (Ctrl+Y)"
              >
                <Redo2 className="w-4 h-4" />
              </button>

              {/* Always-visible Global Zoom Controls (Desktop) */}
              <div className="hidden md:flex items-center bg-app-panel border border-app-border rounded-md px-1 py-0.5 gap-0.5">
                <button
                  type="button"
                  onClick={() => onZoomChange(Math.max(0.25, Math.round((activeTab.zoom - 0.15) * 100) / 100))}
                  className="p-1 rounded hover:bg-app-hover text-app-sec hover:text-app-text"
                  title="Alejar Zoom (Ctrl + -)"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onZoomChange(1)}
                  className="px-1.5 text-[11px] font-mono font-semibold text-app-text hover:text-indigo-600 min-w-[44px] text-center"
                  title="Restablecer Zoom al 100% (Ctrl + 0)"
                >
                  {Math.round(activeTab.zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => onZoomChange(Math.min(4, Math.round((activeTab.zoom + 0.15) * 100) / 100))}
                  className="p-1 rounded hover:bg-app-hover text-app-sec hover:text-app-text"
                  title="Acercar Zoom (Ctrl + +)"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="relative hidden lg:flex items-center">
                <Search className="w-3.5 h-3.5 text-app-muted absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar en PDF..."
                  className="pl-8 pr-2.5 py-1 text-xs bg-app-panel border border-app-border rounded-md text-app-text placeholder:text-app-muted focus:outline-none focus:border-indigo-500 w-36"
                />
              </div>
            </>
          )}

          {canInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-md text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-medium shadow-2xs"
              title="Instalar WICER PDF en el Escritorio de Windows (App Offline PWA)"
            >
              <MonitorDown className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Instalar App</span>
            </button>
          )}

          {activeTab && !isHomeActive && (
            <>
              <button
                type="button"
                onClick={() => onOpenRightPanel('collab')}
                className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs border transition-colors ${
                  isCollabConnected
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 font-semibold'
                    : 'bg-app-panel hover:bg-app-hover text-app-text border-app-border'
                }`}
                title="Colaboración P2P en Tiempo Real (WebRTC + Local)"
              >
                <Users className="w-3.5 h-3.5 text-teal-600" />
                <span className="hidden md:inline">{isCollabConnected ? 'Sala Activa' : 'Sala P2P'}</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenModal('command')}
                className="hidden sm:flex items-center gap-1 px-2 py-1 rounded-md text-xs bg-app-panel hover:bg-app-hover text-app-text border border-app-border"
                title="Paleta de Comandos Rápida (Ctrl+K)"
              >
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                <kbd className="text-[10px] px-1 bg-app-card rounded text-app-muted font-mono">Ctrl+K</kbd>
              </button>

              <button
                type="button"
                onClick={() => onExportPdf({ burnPermanentRedactions: true })}
                className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs"
                title="Exportar PDF"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Exportar PDF</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Document-Specific Foxit Ribbon (Shown ONLY when a PDF document tab is active!) */}
      {activeTab && !isHomeActive && (
        <>
          <div className="flex items-center justify-between px-3 bg-app-panel border-b border-app-border overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-0.5">
              {RIBBON_TABS.map((rt) => {
                const isActive = ribbonTab === rt.id;
                return (
                  <button
                    key={rt.id}
                    type="button"
                    onClick={() => setRibbonTab(rt.id)}
                    className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                      isActive
                        ? rt.highlight
                          ? 'border-violet-600 text-violet-600 bg-violet-500/10'
                          : 'border-indigo-600 text-indigo-600 bg-indigo-500/8'
                        : rt.highlight
                          ? 'border-transparent text-violet-600/80 hover:text-violet-600 hover:bg-violet-500/5'
                          : 'border-transparent text-app-sec hover:text-app-text hover:bg-app-hover'
                    }`}
                  >
                    {rt.highlight && <Sparkles className="w-3.5 h-3.5 text-violet-500" />}
                    <span>{rt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Universal Color Swatch Selector */}
            <div className="hidden lg:flex items-center gap-1.5 pl-3">
              <span className="text-[11px] text-app-muted">Color:</span>
              {['#ef4444', '#f59e0b', '#10b981', '#2563eb', '#7c3aed', '#1e293b'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setActiveColor(c)}
                  className={`w-4 h-4 rounded-full border ${
                    activeColor === c ? 'ring-2 ring-indigo-500 scale-110 border-white' : 'border-app-borderstrong'
                  }`}
                  style={{ backgroundColor: c }}
                  title={`Color ${c}`}
                />
              ))}
              <input
                type="color"
                value={activeColor}
                onChange={(e) => setActiveColor(e.target.value)}
                className="w-5 h-5 bg-transparent cursor-pointer border-0 p-0"
                title="Color personalizado"
              />
            </div>
          </div>

          {/* Contextual Ribbon Tool Strip */}
          <div className="flex items-center gap-1 px-3 py-1.5 bg-app-panel overflow-x-auto no-scrollbar min-h-[58px]">
            {ribbonTab === 'home' && (
              <>
                <ToolBtn tool="hand" icon={<Hand className="w-4 h-4" />} label="Mano" />
                <ToolBtn tool="select" icon={<MousePointer className="w-4 h-4" />} label="Seleccionar" />
                <ToolBtn
                  tool="edit-native-text"
                  accent
                  icon={<Type className="w-4 h-4" />}
                  label="Editar PDF Nativo"
                  badge="PRO"
                />
                <ToolBtn tool="snapshot" icon={<Camera className="w-4 h-4" />} label="Instantánea" />
                <Divider />

                <ToolBtn
                  onClick={() => onZoomChange(Math.max(0.25, Math.round((activeTab.zoom - 0.15) * 100) / 100))}
                  icon={<ZoomOut className="w-4 h-4" />}
                  label="Alejar"
                />
                <span className="px-2 py-1 text-xs font-mono font-semibold bg-app-card border border-app-border rounded text-app-text">
                  {Math.round(activeTab.zoom * 100)}%
                </span>
                <ToolBtn
                  onClick={() => onZoomChange(Math.min(4, Math.round((activeTab.zoom + 0.15) * 100) / 100))}
                  icon={<ZoomIn className="w-4 h-4" />}
                  label="Acercar"
                />
                <ToolBtn onClick={onFitWidth} icon={<Maximize2 className="w-4 h-4" />} label="Ajustar Ancho" />
                <ToolBtn onClick={onFitPage} icon={<Maximize2 className="w-4 h-4 rotate-90" />} label="Ajustar Pág." />
                <Divider />

                <div className="flex flex-col gap-1 px-1.5">
                  <span className="text-[10px] text-app-muted uppercase tracking-wider">Disposición</span>
                  <select
                    value={activeTab.viewMode}
                    onChange={(e) => onViewModeChange(e.target.value as DocumentTab['viewMode'])}
                    className="text-xs bg-app-card border border-app-border rounded px-2 py-1 text-app-text"
                  >
                    <option value="continuous">Continuo Vertical</option>
                    <option value="single">Página Única</option>
                    <option value="two-page">Doble Página (Libro)</option>
                    <option value="reflow">Modo Lectura Líquida Reflow</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1 px-1.5">
                  <span className="text-[10px] text-app-muted uppercase tracking-wider">Filtro del Papel</span>
                  <select
                    value={activeTab.readingFilter}
                    onChange={(e) => onFilterChange(e.target.value as ReadingFilter)}
                    className="text-xs bg-app-card border border-app-border rounded px-2 py-1 text-app-text"
                  >
                    <option value="normal">Papel Original</option>
                    <option value="sepia">Lectura Cálida Sepia</option>
                    <option value="eink">Tinta Electrónica E-Ink</option>
                    <option value="dark">Papel Invertido Noche</option>
                    <option value="blueprint">Ingeniería Blueprint</option>
                  </select>
                </div>

                <Divider />
                <ToolBtn
                  active={activeTab.bionicReading && activeTab.viewMode === 'reflow'}
                  onClick={() => {
                    if (activeTab.viewMode !== 'reflow') onViewModeChange('reflow');
                    onToggleBionic();
                  }}
                  icon={<BookOpen className="w-4 h-4" />}
                  label="Lectura Biónica"
                />
                <ToolBtn
                  onClick={() => onOpenModal('rsvp')}
                  accent
                  icon={<Zap className="w-4 h-4" />}
                  label="Lector 500 PPM"
                />
                <ToolBtn
                  active={isSpeaking}
                  onClick={onToggleTts}
                  icon={<Volume2 className="w-4 h-4" />}
                  label={isSpeaking ? 'Detener Voz' : 'Leer en Voz Alta'}
                />
              </>
            )}

            {ribbonTab === 'edit' && (
              <>
                <ToolBtn
                  tool="edit-native-text"
                  icon={<Type className="w-4 h-4" />}
                  label="Editar Texto Nativo"
                  badge="DIRECTO"
                />
                <ToolBtn
                  tool="patch-text"
                  accent
                  icon={<Wand2 className="w-4 h-4 text-emerald-600" />}
                  label="Corregir Zona (Sin OCR)"
                  badge="RÁPIDO"
                />
                <ToolBtn tool="add-text" icon={<FileText className="w-4 h-4" />} label="Añadir Texto" />
                <ToolBtn tool="add-image" icon={<ImageIcon className="w-4 h-4" />} label="Insertar Imagen" />
                <ToolBtn tool="link" icon={<Link2 className="w-4 h-4" />} label="Añadir Enlace" />
                <Divider />
                <ToolBtn tool="rect" icon={<Square className="w-4 h-4" />} label="Rectángulo" />
                <ToolBtn
                  tool="ellipse"
                  icon={<div className="w-4 h-4 rounded-full border-2 border-current" />}
                  label="Elipse"
                />
                <ToolBtn tool="line" icon={<Minus className="w-4 h-4" />} label="Línea" />
                <ToolBtn tool="arrow" icon={<PenTool className="w-4 h-4" />} label="Flecha" />
                <Divider />
                <ToolBtn onClick={() => onCreateTemplate('invoice')} icon={<FilePlus2 className="w-4 h-4" />} label="Plantilla Factura" />
                <ToolBtn onClick={() => onCreateTemplate('nda')} icon={<FilePlus2 className="w-4 h-4" />} label="Plantilla NDA" />
                <ToolBtn onClick={() => onCreateTemplate('grid')} icon={<FilePlus2 className="w-4 h-4" />} label="Hoja Ingeniería" />
              </>
            )}

            {ribbonTab === 'comment' && (
              <>
                <ToolBtn tool="highlight" icon={<Highlighter className="w-4 h-4" />} label="Resaltar" />
                <ToolBtn tool="underline" icon={<Underline className="w-4 h-4" />} label="Subrayar" />
                <ToolBtn tool="strikeout" icon={<Strikethrough className="w-4 h-4" />} label="Tachar" />
                <Divider />
                <ToolBtn tool="sticky-note" icon={<MessageSquare className="w-4 h-4" />} label="Nota Adhesiva" />
                <ToolBtn tool="callout" icon={<Type className="w-4 h-4" />} label="Llamada" />
                <ToolBtn tool="freehand" icon={<PenTool className="w-4 h-4" />} label="Lápiz Libre" />
                <ToolBtn tool="cloud" icon={<Cloud className="w-4 h-4" />} label="Nube Revisión" />
                <ToolBtn tool="eraser" icon={<Eraser className="w-4 h-4" />} label="Borrador" />
                <Divider />
                <ToolBtn tool="stamp" icon={<Stamp className="w-4 h-4" />} label="Estampar Sello" />
                <div className="flex flex-col gap-1 px-1.5">
                  <span className="text-[10px] text-app-muted uppercase">Sello Dinámico</span>
                  <select
                    value={activeStamp}
                    onChange={(e) => {
                      setActiveStamp(e.target.value as StampPreset);
                      setActiveTool('stamp');
                    }}
                    className="text-xs bg-app-card border border-app-border rounded px-2 py-1 text-app-text"
                  >
                    {STAMP_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {ribbonTab === 'organize' && (
              <>
                <ToolBtn
                  onClick={() => onOpenModal('organizer')}
                  accent
                  icon={<Layers className="w-4 h-4" />}
                  label="Organizador Visual & Split"
                />
                <Divider />
                <ToolBtn onClick={() => onRotateCurrentPage(-90)} icon={<RotateCcw className="w-4 h-4" />} label="Rotar Izq." />
                <ToolBtn onClick={() => onRotateCurrentPage(90)} icon={<RotateCw className="w-4 h-4" />} label="Rotar Der." />
                <ToolBtn onClick={onInsertBlankPage} icon={<Plus className="w-4 h-4" />} label="Insertar Página" />
                <ToolBtn onClick={onMergeFilePicker} icon={<FolderOpen className="w-4 h-4" />} label="Fusionar PDF" />
                <ToolBtn onClick={onExtractCurrentPage} icon={<Scissors className="w-4 h-4" />} label="Extraer Página" />
                <ToolBtn tool="crop" icon={<Crop className="w-4 h-4" />} label="Recortar Área" />
                <ToolBtn
                  onClick={onDeleteCurrentPage}
                  danger
                  icon={<Trash2 className="w-4 h-4" />}
                  label="Eliminar Página"
                />
                <Divider />
                <ToolBtn
                  onClick={() => onOpenModal('watermark-bates')}
                  accent
                  icon={<Hash className="w-4 h-4" />}
                  label="Marca de Agua, Pie y Bates"
                />
              </>
            )}

            {ribbonTab === 'forms' && (
              <>
                <ToolBtn tool="form-text" icon={<FormInput className="w-4 h-4" />} label="Campo de Texto" />
                <ToolBtn tool="form-checkbox" icon={<CheckSquare className="w-4 h-4" />} label="Casilla Verif." />
                <ToolBtn tool="form-dropdown" icon={<ListChecks className="w-4 h-4" />} label="Desplegable" />
                <Divider />
                <ToolBtn
                  onClick={onAutoDetectForms}
                  accent
                  icon={<Wand2 className="w-4 h-4" />}
                  label="Auto-Detectar Campos"
                  badge="IA"
                />
                <Divider />
                <ToolBtn
                  onClick={() => onExportPdf({ flattenForms: false })}
                  icon={<Download className="w-4 h-4" />}
                  label="Guardar AcroForm Rellenable"
                />
                <ToolBtn
                  onClick={() => onExportPdf({ flattenForms: true })}
                  icon={<Lock className="w-4 h-4" />}
                  label="Aplanar Campos (Flatten)"
                />
              </>
            )}

            {ribbonTab === 'protect' && (
              <>
                <ToolBtn
                  onClick={onOpenPasswordEncrypt}
                  accent
                  icon={<KeyRound className="w-4 h-4 text-emerald-600" />}
                  label="Cifrar AES-256 / Clave PDF"
                  badge="AES"
                />
                <ToolBtn
                  onClick={() => onOpenModal('signature')}
                  accent
                  icon={<PenTool className="w-4 h-4" />}
                  label="Firmar Documento (eSign)"
                />
                <ToolBtn
                  onClick={() => onOpenRightPanel('security')}
                  accent
                  icon={<ShieldCheck className="w-4 h-4" />}
                  label="Sello Criptográfico SHA-256"
                />
                <Divider />
                <ToolBtn
                  onClick={onAutoScanPii}
                  danger
                  icon={<ShieldAlert className="w-4 h-4" />}
                  label="Auto-Detectar PII (RGPD)"
                  badge="SMART"
                />
                <ToolBtn tool="redact-area" danger icon={<Eye className="w-4 h-4" />} label="Marcar Censura Manual" />
                <ToolBtn
                  onClick={onApplyAllRedactions}
                  danger
                  icon={<Lock className="w-4 h-4" />}
                  label="Aplicar Censura Irreversible"
                />
                <Divider />
                <ToolBtn
                  onClick={() => onExportPdf({ sanitizeMetadata: true, burnPermanentRedactions: true })}
                  icon={<ShieldCheck className="w-4 h-4" />}
                  label="Exportar PDF Sanitizado"
                />
              </>
            )}

            {ribbonTab === 'convert' && (
              <>
                <ToolBtn
                  onClick={() => onOpenModal('ocr')}
                  accent
                  icon={<ScanText className="w-4 h-4" />}
                  label="OCR Local (Escaneos)"
                  badge="WASM"
                />
                <Divider />
                <ToolBtn onClick={onExportWord} icon={<FileText className="w-4 h-4 text-blue-600" />} label="A Word (.docx)" />
                <ToolBtn
                  onClick={onExportExcel}
                  icon={<FileSpreadsheet className="w-4 h-4 text-emerald-600" />}
                  label="A Excel (.xlsx)"
                />
                <ToolBtn
                  onClick={() => onOpenRightPanel('tables')}
                  accent
                  icon={<Table2 className="w-4 h-4" />}
                  label="Extractor de Tablas + Gráficos"
                />
                <ToolBtn onClick={onExportImagesZip} icon={<ImageIcon className="w-4 h-4" />} label="A Imágenes (.zip)" />
                <ToolBtn onClick={onExportMarkdown} icon={<FileText className="w-4 h-4" />} label="A Markdown (.md)" />
                <ToolBtn onClick={onExportHtml} icon={<FileText className="w-4 h-4" />} label="A Web (.html)" />
                <Divider />
                <ToolBtn onClick={onImagesToPdfPicker} icon={<FilePlus2 className="w-4 h-4" />} label="Imágenes -> PDF" />
                <ToolBtn
                  onClick={() => onOpenModal('markdown-create')}
                  icon={<FilePlus2 className="w-4 h-4" />}
                  label="Markdown -> PDF"
                />
              </>
            )}

            {ribbonTab === 'measure' && (
              <>
                <ToolBtn
                  tool="measure-calibrate"
                  accent
                  icon={<Ruler className="w-4 h-4" />}
                  label="Calibrar con 2 Puntos"
                />
                <ToolBtn onClick={onPresetScale100} icon={<Wand2 className="w-4 h-4" />} label="Escala Plano 1:100" />
                <span className="px-2 py-1 text-[11px] font-mono bg-app-card border border-app-border rounded text-teal-600 font-semibold">
                  {activeTab.scaleCalibration.scaleLabel} ({activeTab.scaleCalibration.unit})
                </span>
                <Divider />
                <ToolBtn tool="measure-distance" icon={<Ruler className="w-4 h-4" />} label="Medir Distancia" />
                <ToolBtn tool="measure-perimeter" icon={<PenTool className="w-4 h-4" />} label="Medir Perímetro" />
                <ToolBtn tool="measure-area" icon={<Square className="w-4 h-4" />} label="Medir Área (m²)" />
                <Divider />
                <ToolBtn
                  onClick={() => onOpenModal('compare')}
                  accent
                  icon={<GitCompare className="w-4 h-4" />}
                  label="Comparar Versiones PDF (Diff)"
                  badge="PRO"
                />
              </>
            )}

            {ribbonTab === 'ai' && (
              <>
                <ToolBtn
                  onClick={() => onOpenRightPanel('ai')}
                  accent
                  icon={<Bot className="w-4 h-4" />}
                  label="Copiloto IA Local & BYOM"
                />
                <ToolBtn
                  onClick={() => onOpenRightPanel('mindmap')}
                  accent
                  icon={<Network className="w-4 h-4" />}
                  label="Mapa Mental del PDF"
                  badge="NUEVO"
                />
                <ToolBtn
                  onClick={() => onOpenRightPanel('tables')}
                  accent
                  icon={<Table2 className="w-4 h-4" />}
                  label="Tablas en Vivo + Gráficos"
                  badge="NUEVO"
                />
                <ToolBtn
                  onClick={() => onOpenRightPanel('pipelines')}
                  accent
                  icon={<Workflow className="w-4 h-4" />}
                  label="Macro-Pipelines 1 Clic"
                />
                <ToolBtn
                  onClick={() => onOpenRightPanel('collab')}
                  accent
                  icon={<Users className="w-4 h-4 text-teal-600" />}
                  label="Colaboración P2P WebRTC"
                  badge="LIVE"
                />
                <Divider />
                <ToolBtn
                  onClick={() => onOpenModal('rsvp')}
                  icon={<Zap className="w-4 h-4 text-amber-500" />}
                  label="Lectura Rápida RSVP"
                />
              </>
            )}
          </div>
        </>
      )}
    </header>
  );
};
