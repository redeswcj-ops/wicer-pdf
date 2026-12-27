import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Boxes,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Cloud,
  Command,
  Contrast,
  Copy,
  Crop,
  Download,
  Eraser,
  EyeOff,
  FileCode2,
  FileImage,
  FileInput,
  FileMinus2,
  FileOutput,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Gauge,
  GitCompare,
  Hand,
  Highlighter,
  House,
  Image as ImageIcon,
  LayoutGrid,
  LayoutTemplate,
  Link2,
  ListChecks,
  LucideIcon,
  MessageSquare,
  MessageSquareText,
  Minus,
  MonitorDown,
  MoreHorizontal,
  MousePointer2,
  Move,
  Network,
  PanelLeft,
  PenLine,
  PenTool,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  ScanSearch,
  ScanText,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Stamp,
  StickyNote,
  Strikethrough,
  Table,
  TextCursorInput,
  Type,
  Underline,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  Workflow,
  X,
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
import { Logo, MenuButton, ThemeSwitch } from './ui';

export interface EditorChromeProps {
  tabs: DocumentTab[];
  activeTab: DocumentTab;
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
  onJumpToPage: (pageIndex: number) => void;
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
  isLeftPanelOpen: boolean;
  onToggleLeftPanel: () => void;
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
  onExportPdf: (opts?: { flattenForms?: boolean; sanitizeMetadata?: boolean }) => void;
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

const COLORS = [
  { hex: '#ef4444', name: 'Rojo' },
  { hex: '#f59e0b', name: 'Ámbar' },
  { hex: '#10b981', name: 'Verde' },
  { hex: '#2563eb', name: 'Azul' },
  { hex: '#7c3aed', name: 'Violeta' },
  { hex: '#1e293b', name: 'Negro' },
];

const STAMPS: StampPreset[] = [
  'APROBADO',
  'CONFIDENCIAL',
  'BORRADOR',
  'URGENTE',
  'PAGADO',
  'FIRMAR AQUÍ',
  'REVISADO',
  'COPIA CONTROLADA',
];

const VIEW_MODES: Array<[DocumentTab['viewMode'], string]> = [
  ['continuous', 'Páginas seguidas'],
  ['single', 'Una página'],
  ['two-page', 'Dos páginas'],
  ['reflow', 'Solo texto'],
];

const FILTERS: Array<[ReadingFilter, string]> = [
  ['normal', 'Original'],
  ['sepia', 'Crema'],
  ['eink', 'Tinta electrónica'],
  ['dark', 'Noche'],
  ['blueprint', 'Plano azul'],
];

const MODES: Array<{ id: RibbonTabId; label: string; Icon: LucideIcon }> = [
  { id: 'home', label: 'Ver', Icon: BookOpen },
  { id: 'edit', label: 'Editar', Icon: Pencil },
  { id: 'comment', label: 'Comentar', Icon: MessageSquare },
  { id: 'protect', label: 'Firmar', Icon: PenTool },
  { id: 'organize', label: 'Páginas', Icon: LayoutGrid },
];

const MORE_MODES: Array<{ id: RibbonTabId; label: string; Icon: LucideIcon }> = [
  { id: 'convert', label: 'Convertir', Icon: FileOutput },
  { id: 'forms', label: 'Formularios', Icon: ListChecks },
  { id: 'measure', label: 'Medir planos', Icon: Ruler },
  { id: 'ai', label: 'Análisis y equipo', Icon: Sparkles },
];

const chooseMode = (p: EditorChromeProps, id: RibbonTabId) => {
  p.setRibbonTab(id);
  // Al cambiar de modo no se arrastra la herramienta anterior
  p.setActiveTool(id === 'edit' ? 'edit-native-text' : 'select');
};

const Item: React.FC<{
  Icon?: LucideIcon;
  label: string;
  hint?: string;
  checked?: boolean;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
}> = ({ Icon, label, hint, checked, disabled, danger, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-pressed={checked}
    className={`menu-item ${checked ? '!text-app-accent font-medium' : ''} ${danger ? '!text-app-danger' : ''}`}
  >
    {Icon && <Icon className={`w-4 h-4 shrink-0 ${checked || danger ? '' : 'text-app-sec'}`} strokeWidth={1.75} />}
    <span className="flex-1 truncate">{label}</span>
    {hint && <span className="text-xs text-app-muted">{hint}</span>}
  </button>
);

const Rule = () => <div className="my-1.5 h-px bg-app-border" />;

const MoreMenuItems: React.FC<EditorChromeProps> = (p) => (
  <>
    <div className="md:hidden">
      <Item
        Icon={BookOpen}
        label="Opciones de lectura"
        checked={p.ribbonTab === 'home'}
        onClick={() => chooseMode(p, 'home')}
      />
    </div>
    {MORE_MODES.map((m) => (
      <Item key={m.id} Icon={m.Icon} label={m.label} checked={p.ribbonTab === m.id} onClick={() => chooseMode(p, m.id)} />
    ))}
    <Rule />
    <div className="md:hidden">
      <Item Icon={PanelLeft} label="Miniaturas e índice" onClick={p.onToggleLeftPanel} />
    </div>
    <Item Icon={Command} label="Todas las acciones" hint="Ctrl K" onClick={() => p.onOpenModal('command')} />
    {p.canInstallPwa && <Item Icon={MonitorDown} label="Instalar la app" onClick={p.onInstallPwa} />}
    <Rule />
    <div data-keep-open className="flex items-center justify-between gap-3 px-2.5 py-1">
      <span className="text-sm">Tema</span>
      <ThemeSwitch value={p.uiTheme} onChange={p.onChangeTheme} />
    </div>
  </>
);

/** Barra superior del editor: archivo · modos · exportar. */
export const RibbonToolbar: React.FC<EditorChromeProps> = (p) => {
  const { tabs, activeTab, ribbonTab, searchQuery, setSearchQuery } = p;
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const canUndo = activeTab.historyIndex > 0;
  const canRedo = activeTab.historyIndex < activeTab.history.length - 1;
  const extra = MORE_MODES.find((m) => m.id === ribbonTab);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        searchRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchQuery('');
  };

  return (
    <header className="bar relative z-30 shrink-0 border-b border-app-border select-none">
      <div className="h-14 px-2 sm:px-3 flex items-center gap-1 md:grid md:grid-cols-[1fr_auto_1fr] md:gap-3">
        {/* Archivo */}
        <div className="flex items-center gap-0.5 min-w-0 max-md:flex-1">
          <button type="button" onClick={p.onSelectHome} aria-label="Ir al inicio" title="Inicio" className="btn-icon">
            <Logo className="w-7 h-7" />
          </button>
          <button
            type="button"
            onClick={p.onToggleLeftPanel}
            aria-label="Panel lateral"
            aria-pressed={p.isLeftPanelOpen}
            title="Miniaturas, índice y comentarios"
            className="btn-icon max-md:hidden"
          >
            <PanelLeft className="w-[18px] h-[18px]" strokeWidth={1.75} />
          </button>
          <div className="min-w-0 flex-1 [&>div]:shrink [&>div]:min-w-0">
            <MenuButton
              label={`Archivo: ${activeTab.name}`}
              width="sm:w-80"
              triggerClassName="flex items-center gap-1 h-9 max-md:h-11 max-w-full px-2 rounded-lg hover:bg-app-hover aria-expanded:bg-app-hover transition-colors"
              trigger={
                <>
                  <span className="text-sm font-medium truncate">{activeTab.name}</span>
                  {tabs.length > 1 && <span className="text-xs text-app-muted shrink-0">+{tabs.length - 1}</span>}
                  <ChevronDown className="w-4 h-4 text-app-muted shrink-0" />
                </>
              }
            >
              <div className="menu-label">Documentos abiertos</div>
              {tabs.map((t) => (
                <div key={t.id} className="flex items-center">
                  <div className="flex-1 min-w-0">
                    <Item
                      Icon={FileText}
                      label={t.name}
                      checked={t.id === activeTab.id}
                      onClick={() => p.onSelectDocTab(t.id)}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => p.onCloseDocTab(t.id)}
                    aria-label={`Cerrar ${t.name}`}
                    title="Cerrar"
                    className="btn-icon"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <Rule />
              <Item Icon={FileInput} label="Abrir otro PDF" onClick={p.onOpenFilePicker} />
              <Item Icon={House} label="Ir al inicio" onClick={p.onSelectHome} />
              <div className="menu-label">Nuevo documento</div>
              <Item Icon={FilePlus2} label="En blanco" onClick={() => p.onCreateTemplate('blank')} />
              <Item Icon={LayoutTemplate} label="Factura" onClick={() => p.onCreateTemplate('invoice')} />
              <Item Icon={LayoutTemplate} label="Contrato de confidencialidad" onClick={() => p.onCreateTemplate('nda')} />
              <Item Icon={LayoutTemplate} label="Hoja técnica" onClick={() => p.onCreateTemplate('grid')} />
            </MenuButton>
          </div>
        </div>

        {/* Modos */}
        <nav aria-label="Modos" className="hidden md:flex items-center p-0.5 rounded-lg bg-app-hover">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={ribbonTab === m.id}
              onClick={() => chooseMode(p, m.id)}
              className={`h-8 px-2.5 lg:px-3.5 rounded-md text-sm transition-colors duration-150 ${
                ribbonTab === m.id ? 'bg-app-panel text-app-text font-medium shadow-sm' : 'text-app-sec hover:text-app-text'
              }`}
            >
              {m.label}
            </button>
          ))}
          <MenuButton
            label="Más herramientas"
            align="right"
            triggerClassName={`h-8 px-2.5 lg:px-3.5 rounded-md text-sm inline-flex items-center gap-1 transition-colors duration-150 ${
              extra ? 'bg-app-panel text-app-text font-medium shadow-sm' : 'text-app-sec hover:text-app-text'
            }`}
            trigger={
              <>
                {extra ? extra.label : 'Más'}
                <ChevronDown className="w-3.5 h-3.5" />
              </>
            }
          >
            <MoreMenuItems {...p} />
          </MenuButton>
        </nav>

        {/* Acciones */}
        <div className="flex items-center justify-end gap-0.5">
          <button
            type="button"
            onClick={p.onUndo}
            disabled={!canUndo}
            aria-label="Deshacer"
            title="Deshacer (Ctrl+Z)"
            className="btn-icon"
          >
            <Undo2 className="w-[18px] h-[18px]" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={p.onRedo}
            disabled={!canRedo}
            aria-label="Rehacer"
            title="Rehacer (Ctrl+Y)"
            className="btn-icon"
          >
            <Redo2 className="w-[18px] h-[18px]" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
            aria-label="Buscar en el documento"
            aria-expanded={searchOpen}
            title="Buscar (Ctrl+F)"
            className="btn-icon"
          >
            <Search className="w-[18px] h-[18px]" strokeWidth={1.75} />
          </button>
          {p.isCollabConnected && (
            <button
              type="button"
              onClick={() => p.onOpenRightPanel('collab')}
              aria-label="Sala compartida activa"
              title="Sala compartida activa"
              className="btn-icon !text-app-accent max-sm:hidden"
            >
              <Users className="w-[18px] h-[18px]" strokeWidth={1.75} />
            </button>
          )}
          <div className="ml-1">
            <MenuButton
              label="Exportar"
              align="right"
              triggerClassName="btn btn-primary !h-9 max-md:!h-11 max-md:!w-11 max-md:!px-0"
              trigger={
                <>
                  <Download className="w-4 h-4 lg:hidden" />
                  <span className="max-lg:hidden">Exportar</span>
                  <ChevronDown className="w-4 h-4 max-lg:hidden" />
                </>
              }
            >
              <Item Icon={Download} label="Guardar PDF" hint="Ctrl S" onClick={() => p.onExportPdf()} />
              <Item
                Icon={CheckSquare}
                label="PDF con formularios fijos"
                onClick={() => p.onExportPdf({ flattenForms: true })}
              />
              <Item
                Icon={ShieldCheck}
                label="PDF sin datos ocultos"
                onClick={() => p.onExportPdf({ sanitizeMetadata: true })}
              />
              <Item Icon={ShieldCheck} label="PDF con contraseña…" onClick={p.onOpenPasswordEncrypt} />
              <div className="menu-label">Otros formatos</div>
              <Item Icon={FileText} label="Word" hint=".docx" onClick={p.onExportWord} />
              <Item Icon={FileSpreadsheet} label="Excel" hint=".xlsx" onClick={p.onExportExcel} />
              <Item Icon={FileImage} label="Imágenes" hint=".zip" onClick={p.onExportImagesZip} />
              <Item Icon={FileCode2} label="Markdown" hint=".md" onClick={p.onExportMarkdown} />
              <Item Icon={FileCode2} label="Página web" hint=".html" onClick={p.onExportHtml} />
            </MenuButton>
          </div>
        </div>
      </div>

      {searchOpen && (
        <div className="floating anim-rise absolute top-full right-2 sm:right-3 mt-2 w-[min(22rem,calc(100vw-1rem))] flex items-center gap-1 rounded-xl p-1.5">
          <input
            ref={searchRef}
            autoFocus
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                closeSearch();
              }
            }}
            aria-label="Buscar en el documento"
            placeholder="Buscar en el documento"
            className="field flex-1"
          />
          <button type="button" onClick={closeSearch} aria-label="Cerrar búsqueda" className="btn-icon">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </header>
  );
};

const stripBtn = (active?: boolean, danger?: boolean) =>
  `shrink-0 flex flex-col items-center justify-center gap-0.5 h-12 min-w-[52px] px-2 rounded-lg text-xs whitespace-nowrap transition-colors duration-150 disabled:opacity-35 ${
    active
      ? 'bg-app-accentsoft text-app-accent'
      : danger
        ? 'text-app-danger hover:bg-app-hover'
        : 'text-app-sec hover:bg-app-hover hover:text-app-text'
  }`;

const Action: React.FC<{
  Icon: LucideIcon;
  label: string;
  title?: string;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}> = ({ Icon, label, title, active, danger, disabled, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-pressed={active}
    aria-label={title}
    title={title || label}
    className={stripBtn(active, danger)}
  >
    <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
    {label}
  </button>
);

const Divider = () => <span aria-hidden className="shrink-0 w-px h-7 mx-1 bg-app-border" />;

/** Herramientas del modo activo, flotando sobre el documento. */
export const ToolStrip: React.FC<EditorChromeProps> = (p) => {
  const { activeTab, activeTool, setActiveTool, ribbonTab } = p;

  const tool = (id: ToolId, Icon: LucideIcon, label: string, title?: string) => (
    <Action
      key={id}
      Icon={Icon}
      label={label}
      title={title}
      active={activeTool === id}
      onClick={() => setActiveTool(activeTool === id && id !== 'select' ? 'select' : id)}
    />
  );
  const menuTrigger = (Icon: LucideIcon, label: string) => (
    <>
      <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
      <span className="inline-flex items-center gap-0.5">
        {label}
        <ChevronDown className="w-3 h-3" />
      </span>
    </>
  );
  const pick = tool('select', MousePointer2, 'Seleccionar');

  const colors = (
    <MenuButton
      label="Color"
      triggerClassName={stripBtn()}
      width="sm:w-auto"
      trigger={
        <>
          <span
            className="w-[18px] h-[18px] rounded-full ring-1 ring-inset ring-black/15"
            style={{ backgroundColor: p.activeColor }}
          />
          <span>Color</span>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-1 p-1">
        {COLORS.map((c) => (
          <button
            key={c.hex}
            type="button"
            aria-label={c.name}
            title={c.name}
            aria-pressed={p.activeColor === c.hex}
            onClick={() => p.setActiveColor(c.hex)}
            className="btn-icon"
          >
            <span
              className={`w-6 h-6 rounded-full ${p.activeColor === c.hex ? 'ring-2 ring-offset-2 ring-app-accent ring-offset-app-panel' : ''}`}
              style={{ backgroundColor: c.hex }}
            />
          </button>
        ))}
        <input
          type="color"
          value={p.activeColor}
          onChange={(e) => p.setActiveColor(e.target.value)}
          aria-label="Color personalizado"
          title="Color personalizado"
          className="w-9 h-9 max-md:w-11 max-md:h-11 p-1 rounded-lg bg-transparent cursor-pointer"
        />
      </div>
    </MenuButton>
  );

  let content: React.ReactNode = null;
  switch (ribbonTab) {
    case 'home':
      content = (
        <>
          {pick}
          {tool('hand', Hand, 'Mover')}
          <MenuButton label="Vista de páginas" triggerClassName={stripBtn()} trigger={menuTrigger(BookOpen, 'Vista')}>
            {VIEW_MODES.map(([id, label]) => (
              <Item key={id} label={label} checked={activeTab.viewMode === id} onClick={() => p.onViewModeChange(id)} />
            ))}
          </MenuButton>
          <MenuButton
            label="Color del papel"
            triggerClassName={stripBtn(activeTab.readingFilter !== 'normal')}
            trigger={menuTrigger(Contrast, 'Papel')}
          >
            {FILTERS.map(([id, label]) => (
              <Item key={id} label={label} checked={activeTab.readingFilter === id} onClick={() => p.onFilterChange(id)} />
            ))}
          </MenuButton>
          <Divider />
          <Action
            Icon={p.isSpeaking ? VolumeX : Volume2}
            label={p.isSpeaking ? 'Parar' : 'Escuchar'}
            title="Leer la página en voz alta"
            active={p.isSpeaking}
            onClick={p.onToggleTts}
          />
          <Action Icon={Gauge} label="Rápida" title="Lectura rápida" onClick={() => p.onOpenModal('rsvp')} />
          <Action
            Icon={Type}
            label="Guiada"
            title="Lectura guiada: resalta el inicio de cada palabra"
            active={activeTab.bionicReading}
            onClick={p.onToggleBionic}
          />
          {tool('snapshot', Copy, 'Captura', 'Guardar una zona como imagen')}
        </>
      );
      break;
    case 'edit':
      content = (
        <>
          {pick}
          {tool('edit-native-text', PenLine, 'Corregir', 'Corregir el texto del documento')}
          {tool('patch-text', ScanSearch, 'Zona', 'Tapar y reescribir una zona')}
          <Divider />
          {tool('add-text', Type, 'Texto', 'Añadir texto')}
          {tool('add-image', ImageIcon, 'Imagen', 'Añadir imagen')}
          {tool('link', Link2, 'Enlace', 'Añadir enlace')}
          <MenuButton
            label="Formas"
            triggerClassName={stripBtn(['rect', 'ellipse', 'line', 'arrow'].includes(activeTool))}
            trigger={menuTrigger(Square, 'Formas')}
          >
            <Item Icon={Square} label="Rectángulo" checked={activeTool === 'rect'} onClick={() => setActiveTool('rect')} />
            <Item Icon={Circle} label="Elipse" checked={activeTool === 'ellipse'} onClick={() => setActiveTool('ellipse')} />
            <Item Icon={Minus} label="Línea" checked={activeTool === 'line'} onClick={() => setActiveTool('line')} />
            <Item Icon={ArrowRight} label="Flecha" checked={activeTool === 'arrow'} onClick={() => setActiveTool('arrow')} />
          </MenuButton>
          {colors}
        </>
      );
      break;
    case 'comment':
      content = (
        <>
          {pick}
          {tool('highlight', Highlighter, 'Resaltar')}
          {tool('underline', Underline, 'Subrayar')}
          {tool('strikeout', Strikethrough, 'Tachar')}
          <Divider />
          {tool('sticky-note', StickyNote, 'Nota')}
          {tool('callout', MessageSquareText, 'Globo', 'Comentario con flecha')}
          {tool('freehand', Pencil, 'Dibujar')}
          {tool('cloud', Cloud, 'Nube', 'Rodear con una nube')}
          <MenuButton label="Sellos" triggerClassName={stripBtn(activeTool === 'stamp')} trigger={menuTrigger(Stamp, 'Sello')}>
            {STAMPS.map((s) => (
              <Item
                key={s}
                label={s.charAt(0) + s.slice(1).toLowerCase()}
                checked={activeTool === 'stamp' && p.activeStamp === s}
                onClick={() => {
                  p.setActiveStamp(s);
                  setActiveTool('stamp');
                }}
              />
            ))}
          </MenuButton>
          {tool('eraser', Eraser, 'Borrar')}
          {colors}
        </>
      );
      break;
    case 'protect':
      content = (
        <>
          <Action Icon={PenTool} label="Firma" title="Crear y colocar una firma" onClick={() => p.onOpenModal('signature')} />
          <Action Icon={ShieldCheck} label="Contraseña" title="Proteger con contraseña" onClick={p.onOpenPasswordEncrypt} />
          <Action
            Icon={CheckSquare}
            label="Huella"
            title="Huella del archivo, para detectar cambios"
            onClick={() => p.onOpenRightPanel('security')}
          />
          <Divider />
          {tool('redact-area', EyeOff, 'Censurar', 'Marcar una zona para censurar')}
          <Action Icon={ScanSearch} label="Buscar datos" title="Buscar datos personales" onClick={p.onAutoScanPii} />
          <Action
            Icon={EyeOff}
            label="Aplicar"
            title="Eliminar para siempre lo marcado"
            danger
            disabled={!activeTab.objects.some((o) => o.kind === 'redaction')}
            onClick={p.onApplyAllRedactions}
          />
        </>
      );
      break;
    case 'organize':
      content = (
        <>
          <Action Icon={LayoutGrid} label="Ordenar" title="Ordenar todas las páginas" onClick={() => p.onOpenModal('organizer')} />
          <Divider />
          <Action Icon={RotateCcw} label="Izquierda" title="Girar a la izquierda" onClick={() => p.onRotateCurrentPage(-90)} />
          <Action Icon={RotateCw} label="Derecha" title="Girar a la derecha" onClick={() => p.onRotateCurrentPage(90)} />
          <Action Icon={FilePlus2} label="Insertar" title="Insertar una página en blanco" onClick={p.onInsertBlankPage} />
          <Action Icon={Boxes} label="Unir" title="Añadir otro PDF" onClick={p.onMergeFilePicker} />
          <Action Icon={FileOutput} label="Extraer" title="Extraer esta página" onClick={p.onExtractCurrentPage} />
          {tool('crop', Crop, 'Recortar')}
          <Action Icon={Stamp} label="Marca de agua" onClick={() => p.onOpenModal('watermark-bates')} />
          <Divider />
          <Action
            Icon={FileMinus2}
            label="Eliminar"
            title="Eliminar esta página"
            danger
            disabled={activeTab.pageCount <= 1}
            onClick={p.onDeleteCurrentPage}
          />
        </>
      );
      break;
    case 'forms':
      content = (
        <>
          {pick}
          {tool('form-text', TextCursorInput, 'Texto', 'Campo de texto')}
          {tool('form-checkbox', CheckSquare, 'Casilla')}
          {tool('form-dropdown', ListChecks, 'Lista', 'Lista desplegable')}
          <Divider />
          <Action Icon={ScanSearch} label="Detectar" title="Detectar campos automáticamente" onClick={p.onAutoDetectForms} />
          <Action Icon={Download} label="Rellenable" title="Guardar PDF rellenable" onClick={() => p.onExportPdf()} />
          <Action
            Icon={FileText}
            label="Fijar"
            title="Guardar con los campos fijos"
            onClick={() => p.onExportPdf({ flattenForms: true })}
          />
        </>
      );
      break;
    case 'convert':
      content = (
        <>
          <Action Icon={ScanText} label="OCR" title="Reconocer texto (OCR)" onClick={() => p.onOpenModal('ocr')} />
          <Action Icon={Table} label="Tablas" title="Revisar las tablas detectadas" onClick={() => p.onOpenRightPanel('tables')} />
          <Divider />
          <Action Icon={FileText} label="Word" onClick={p.onExportWord} />
          <Action Icon={FileSpreadsheet} label="Excel" onClick={p.onExportExcel} />
          <Action Icon={FileImage} label="Imágenes" onClick={p.onExportImagesZip} />
          <Divider />
          <Action Icon={ImageIcon} label="Desde fotos" title="Crear un PDF con imágenes" onClick={p.onImagesToPdfPicker} />
          <Action
            Icon={FileCode2}
            label="Desde texto"
            title="Crear un PDF con texto Markdown"
            onClick={() => p.onOpenModal('markdown-create')}
          />
        </>
      );
      break;
    case 'measure':
      content = (
        <>
          <MenuButton label="Escala" triggerClassName={stripBtn(activeTool === 'measure-calibrate')} trigger={menuTrigger(Ruler, 'Escala')}>
            <div className="menu-label">
              Actual: {activeTab.scaleCalibration.scaleLabel} ({activeTab.scaleCalibration.unit})
            </div>
            <Item Icon={PenLine} label="Calibrar con una medida" onClick={() => setActiveTool('measure-calibrate')} />
            <Item Icon={Ruler} label="Usar 1:100 en metros" onClick={p.onPresetScale100} />
          </MenuButton>
          <Divider />
          {tool('measure-distance', Minus, 'Distancia')}
          {tool('measure-perimeter', Move, 'Perímetro')}
          {tool('measure-area', Square, 'Área')}
          <Divider />
          <Action Icon={GitCompare} label="Comparar" title="Comparar dos versiones" onClick={() => p.onOpenModal('compare')} />
        </>
      );
      break;
    case 'ai':
      content = (
        <>
          <Action Icon={Sparkles} label="Preguntar" title="Resumir y preguntar al documento" onClick={() => p.onOpenRightPanel('ai')} />
          <Action Icon={Network} label="Mapa" title="Mapa mental" onClick={() => p.onOpenRightPanel('mindmap')} />
          <Action Icon={Table} label="Tablas" onClick={() => p.onOpenRightPanel('tables')} />
          <Action Icon={Workflow} label="Automatizar" title="Varias tareas de una vez" onClick={() => p.onOpenRightPanel('pipelines')} />
          <Divider />
          <Action Icon={Users} label="En equipo" title="Revisar en equipo" active={p.isCollabConnected} onClick={() => p.onOpenRightPanel('collab')} />
        </>
      );
  }

  return (
    <div
      role="toolbar"
      aria-label="Herramientas"
      className="floating anim-rise pointer-events-auto max-w-full flex items-center gap-0.5 p-1 rounded-xl overflow-x-auto no-scrollbar"
      key={ribbonTab}
    >
      {content}
    </div>
  );
};

/** Página actual y único control de zoom. */
export const ViewControls: React.FC<EditorChromeProps> = (p) => {
  const { activeTab } = p;
  const [pageText, setPageText] = useState<string | null>(null);
  const commit = () => {
    const n = Number(pageText);
    if (pageText && Number.isInteger(n)) p.onJumpToPage(Math.max(0, Math.min(activeTab.pageCount - 1, n - 1)));
    setPageText(null);
  };
  const isReflow = activeTab.viewMode === 'reflow';
  return (
    <div className="floating pointer-events-auto flex items-center rounded-full px-1 h-11 text-sm text-app-sec">
      <button
        type="button"
        disabled={activeTab.currentPage <= 0}
        onClick={() => p.onJumpToPage(activeTab.currentPage - 1)}
        aria-label="Página anterior"
        className="btn-icon !rounded-full max-sm:hidden"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <label className="flex items-center gap-1 px-1.5 tabular-nums whitespace-nowrap">
        <input
          inputMode="numeric"
          aria-label="Ir a la página"
          value={pageText ?? String(activeTab.currentPage + 1)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setPageText(e.target.value.replace(/\D/g, ''))}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          style={{ width: `${Math.max(2, String(activeTab.pageCount).length) + 1.2}ch` }}
          className="h-7 max-md:h-11 text-center rounded-md bg-transparent hover:bg-app-hover focus:bg-app-hover text-app-text"
        />
        <span>de {activeTab.pageCount}</span>
      </label>
      <button
        type="button"
        disabled={activeTab.currentPage >= activeTab.pageCount - 1}
        onClick={() => p.onJumpToPage(activeTab.currentPage + 1)}
        aria-label="Página siguiente"
        className="btn-icon !rounded-full max-sm:hidden"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
      {!isReflow && (
        <>
          <span aria-hidden className="w-px h-5 mx-1 bg-app-border" />
          <button
            type="button"
            onClick={() => p.onZoomChange(activeTab.zoom - 0.15)}
            aria-label="Alejar"
            title="Alejar (Ctrl −)"
            className="btn-icon !rounded-full"
          >
            <Minus className="w-4 h-4" />
          </button>
          <MenuButton
            label="Zoom"
            side="top"
            align="right"
            width="sm:w-52"
            triggerClassName="h-9 max-md:h-11 min-w-[52px] rounded-lg text-app-text tabular-nums hover:bg-app-hover transition-colors"
            trigger={`${Math.round(activeTab.zoom * 100)} %`}
          >
            <Item label="Ajustar al ancho" onClick={p.onFitWidth} />
            <Item label="Página completa" onClick={p.onFitPage} />
            <Rule />
            {[50, 75, 100, 125, 150, 200, 300, 400].map((z) => (
              <Item
                key={z}
                label={`${z} %`}
                checked={Math.round(activeTab.zoom * 100) === z}
                onClick={() => p.onZoomChange(z / 100)}
              />
            ))}
          </MenuButton>
          <button
            type="button"
            onClick={() => p.onZoomChange(activeTab.zoom + 0.15)}
            aria-label="Acercar"
            title="Acercar (Ctrl +)"
            className="btn-icon !rounded-full"
          >
            <Plus className="w-4 h-4" />
          </button>
        </>
      )}
    </div>
  );
};

/** Barra inferior del móvil. Volver a tocar el modo activo regresa a la lectura. */
export const MobileBar: React.FC<EditorChromeProps> = (p) => {
  const cls = (active: boolean) =>
    `flex-1 flex flex-col items-center justify-center gap-0.5 h-14 w-full text-xs transition-colors ${
      active ? 'text-app-accent font-medium' : 'text-app-sec'
    }`;
  const inMore = MORE_MODES.some((m) => m.id === p.ribbonTab);
  return (
    <nav
      aria-label="Modos"
      className="md:hidden bar relative z-30 shrink-0 border-t border-app-border flex safe-bottom select-none"
    >
      {MODES.filter((m) => m.id !== 'home').map((m) => {
        const active = p.ribbonTab === m.id;
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={active}
            onClick={() => chooseMode(p, active ? 'home' : m.id)}
            className={cls(active)}
          >
            <m.Icon className="w-[22px] h-[22px]" strokeWidth={1.75} />
            {m.label}
          </button>
        );
      })}
      <div className="flex-1 [&>div]:w-full">
        <MenuButton
          label="Más herramientas"
          side="top"
          align="right"
          triggerClassName={cls(inMore)}
          trigger={
            <>
              <MoreHorizontal className="w-[22px] h-[22px]" strokeWidth={1.75} />
              Más
            </>
          }
        >
          <MoreMenuItems {...p} />
        </MenuButton>
      </div>
    </nav>
  );
};
