import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  Clock,
  Eraser,
  EyeOff,
  FileCode2,
  FileImage,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GitCompare,
  Hash,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Lock,
  MonitorDown,
  PenTool,
  Ruler,
  ScanText,
  Scissors,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  DocumentTab,
  RecentDocEntry,
  RibbonTabId,
  RightPanelId,
  ToolId,
  UiTheme,
} from '../types/pdf';
import { ActiveModalType } from './StudioModals';
import { SEO_TOOL_ROUTES, SeoToolRoute } from '../services/seoRoutes';

export interface QuickWorkflowOptions {
  ribbon: RibbonTabId;
  tool?: ToolId;
  modal?: ActiveModalType;
  openEncryptModal?: boolean;
  rightPanel?: RightPanelId;
  autoExport?: 'word' | 'excel' | 'images';
  forcePickFile?: boolean;
}

interface HomeWelcomeHubProps {
  openTabs: DocumentTab[];
  recentDocs: RecentDocEntry[];
  activeSeoRoute: SeoToolRoute | null;
  onNavigateSeoPath: (path: string) => void;
  onSelectOpenTab: (tabId: string) => void;
  onOpenRecentDoc: (entry: RecentDocEntry) => void;
  onRemoveRecentDoc: (name: string) => void;
  onOpenFilePicker: () => void;
  onQuickMergePdfsPicker: () => void;
  onImagesToPdfPicker: () => void;
  onCreateTemplate: (tpl: 'blank' | 'invoice' | 'nda' | 'grid') => void;
  onOpenMarkdownCreator: () => void;
  onLaunchQuickWorkflow: (opts: QuickWorkflowOptions) => void;
  uiTheme: UiTheme;
  onChangeTheme: (t: UiTheme) => void;
  isOnline: boolean;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
}

type ToolCategory = 'all' | 'edit' | 'organize' | 'convert' | 'security' | 'advanced';

interface QuickToolCard {
  id: string;
  title: string;
  desc: string;
  category: Exclude<ToolCategory, 'all'>;
  keywords: string;
  badge?: string;
  badgeColor?: string;
  icon: React.ReactNode;
  iconBoxClass: string;
  run: (forcePickFile: boolean) => void;
}

const CATEGORIES: Array<{ id: ToolCategory; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'edit', label: 'Editar y Firmar' },
  { id: 'organize', label: 'Organizar' },
  { id: 'convert', label: 'Convertir' },
  { id: 'security', label: 'Seguridad' },
  { id: 'advanced', label: 'Avanzado' },
];

export const HomeWelcomeHub: React.FC<HomeWelcomeHubProps> = ({
  openTabs,
  recentDocs,
  activeSeoRoute,
  onNavigateSeoPath,
  onSelectOpenTab,
  onOpenRecentDoc,
  onRemoveRecentDoc,
  onOpenFilePicker,
  onQuickMergePdfsPicker,
  onImagesToPdfPicker,
  onCreateTemplate,
  onOpenMarkdownCreator,
  onLaunchQuickWorkflow,
  uiTheme,
  onChangeTheme,
  isOnline,
  canInstallPwa,
  onInstallPwa,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<ToolCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [targetMode, setTargetMode] = useState<'current' | 'new'>('current');

  const lastOpenTab = openTabs.length > 0 ? openTabs[openTabs.length - 1] : null;
  const shouldForcePick = !lastOpenTab || targetMode === 'new';

  const toolCards = useMemo<QuickToolCard[]>(
    () => [
      {
        id: 'merge',
        title: 'Unir PDF',
        desc: 'Junta 2 o más archivos PDF en uno solo al instante.',
        category: 'organize',
        keywords: 'unir juntar fusionar combinar merge varios pdf',
        badge: 'Popular',
        badgeColor: 'bg-rose-500/15 text-rose-600 border-rose-500/25',
        icon: <Layers className="w-6 h-6 text-rose-600" />,
        iconBoxClass: 'bg-rose-500/12 border-rose-500/25',
        run: () => onQuickMergePdfsPicker(),
      },
      {
        id: 'edit-text',
        title: 'Editar Texto PDF',
        desc: 'Toca cualquier texto o cifra para cambiarlo directamente.',
        category: 'edit',
        keywords: 'editar texto modificar cambiar escribir nativo',
        badge: 'Popular',
        badgeColor: 'bg-indigo-500/15 text-indigo-600 border-indigo-500/25',
        icon: <Type className="w-6 h-6 text-indigo-600" />,
        iconBoxClass: 'bg-indigo-500/12 border-indigo-500/25',
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'edit', tool: 'edit-native-text', forcePickFile: force }),
      },
      {
        id: 'patch-zone',
        title: 'Corregir Zona',
        desc: 'Tapa y reescribe un dato en facturas o escaneos sin OCR.',
        category: 'edit',
        keywords: 'corregir zona tapar borrar reescribir factura escaneo sin ocr parche',
        badge: 'Sin OCR',
        badgeColor: 'bg-sky-500/15 text-sky-600 border-sky-500/25',
        icon: <Eraser className="w-6 h-6 text-sky-600" />,
        iconBoxClass: 'bg-sky-500/12 border-sky-500/25',
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'edit', tool: 'patch-text', forcePickFile: force }),
      },
      {
        id: 'split-organize',
        title: 'Dividir y Organizar',
        desc: 'Extrae, reordena, rota o elimina páginas de tu PDF.',
        category: 'organize',
        keywords: 'dividir separar extraer rotar eliminar paginas organizar',
        icon: <Scissors className="w-6 h-6 text-orange-600" />,
        iconBoxClass: 'bg-orange-500/12 border-orange-500/25',
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'organize', modal: 'organizer', forcePickFile: force }),
      },
      {
        id: 'pdf-to-word',
        title: 'PDF a Word',
        desc: 'Convierte tu PDF a documento Word (.docx) en 1 clic.',
        category: 'convert',
        keywords: 'pdf a word docx convertir exportar documento',
        badge: '1 clic',
        badgeColor: 'bg-blue-500/15 text-blue-600 border-blue-500/25',
        icon: <FileText className="w-6 h-6 text-blue-600" />,
        iconBoxClass: 'bg-blue-500/12 border-blue-500/25',
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'convert', autoExport: 'word', forcePickFile: force }),
      },
      {
        id: 'pdf-to-excel',
        title: 'PDF a Excel',
        desc: 'Extrae tablas y cifras del PDF a hojas de cálculo (.xlsx).',
        category: 'convert',
        keywords: 'pdf a excel xlsx tablas datos hoja calculo',
        icon: <FileSpreadsheet className="w-6 h-6 text-emerald-600" />,
        iconBoxClass: 'bg-emerald-500/12 border-emerald-500/25',
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'convert', autoExport: 'excel', forcePickFile: force }),
      },
      {
        id: 'images-to-pdf',
        title: 'Fotos a PDF',
        desc: 'Une imágenes JPG o PNG en un solo archivo PDF limpio.',
        category: 'convert',
        keywords: 'imagenes fotos jpg png a pdf convertir crear',
        icon: <ImageIcon className="w-6 h-6 text-amber-600" />,
        iconBoxClass: 'bg-amber-500/12 border-amber-500/25',
        run: () => onImagesToPdfPicker(),
      },
      {
        id: 'pdf-to-images',
        title: 'PDF a Imágenes',
        desc: 'Exporta cada página del PDF como imagen PNG (.zip).',
        category: 'convert',
        keywords: 'pdf a imagenes png jpg fotos zip exportar',
        icon: <FileImage className="w-6 h-6 text-teal-600" />,
        iconBoxClass: 'bg-teal-500/12 border-teal-500/25',
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'convert', autoExport: 'images', forcePickFile: force }),
      },
      {
        id: 'ocr',
        title: 'OCR Escaneados',
        desc: 'Reconoce texto en documentos escaneados (3 niveles).',
        category: 'convert',
        keywords: 'ocr reconocer texto escaneado imagen foto lectura',
        badge: '3 niveles',
        badgeColor: 'bg-violet-500/15 text-violet-600 border-violet-500/25',
        icon: <ScanText className="w-6 h-6 text-violet-600" />,
        iconBoxClass: 'bg-violet-500/12 border-violet-500/25',
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'convert', modal: 'ocr', forcePickFile: force }),
      },
      {
        id: 'sign',
        title: 'Firmar PDF',
        desc: 'Dibuja, escribe o sube foto de tu firma electrónica.',
        category: 'edit',
        keywords: 'firmar firma electronica esign rubrica contrato',
        icon: <PenTool className="w-6 h-6 text-emerald-600" />,
        iconBoxClass: 'bg-emerald-500/12 border-emerald-500/25',
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'protect', modal: 'signature', forcePickFile: force }),
      },
      {
        id: 'protect',
        title: 'Proteger PDF',
        desc: 'Pon contraseña al PDF o cifra con bóveda AES-256.',
        category: 'security',
        keywords: 'proteger contraseña clave password cifrar bloquear seguridad aes',
        icon: <Lock className="w-6 h-6 text-rose-600" />,
        iconBoxClass: 'bg-rose-500/12 border-rose-500/25',
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'protect', openEncryptModal: true, forcePickFile: force }),
      },
      {
        id: 'redact',
        title: 'Censurar Datos',
        desc: 'Oculta y destruye datos privados (cédulas, cuentas, emails).',
        category: 'security',
        keywords: 'censurar tapar tachar datos privados rgpd pii confidencial',
        icon: <EyeOff className="w-6 h-6 text-slate-600" />,
        iconBoxClass: 'bg-slate-500/12 border-slate-500/25',
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'protect', tool: 'redact-area', forcePickFile: force }),
      },
      {
        id: 'watermark',
        title: 'Marca de Agua',
        desc: 'Añade marcas de agua, encabezados o numeración.',
        category: 'organize',
        keywords: 'marca de agua numerar paginas encabezado pie bates sello',
        icon: <Hash className="w-6 h-6 text-cyan-600" />,
        iconBoxClass: 'bg-cyan-500/12 border-cyan-500/25',
        run: (force) =>
          onLaunchQuickWorkflow({
            ribbon: 'organize',
            modal: 'watermark-bates',
            forcePickFile: force,
          }),
      },
      {
        id: 'compare',
        title: 'Comparar PDFs',
        desc: 'Encuentra diferencias visuales y de texto entre 2 versiones.',
        category: 'advanced',
        keywords: 'comparar diferencias diff dos versiones cambios',
        icon: <GitCompare className="w-6 h-6 text-teal-600" />,
        iconBoxClass: 'bg-teal-500/12 border-teal-500/25',
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'measure', modal: 'compare', forcePickFile: force }),
      },
      {
        id: 'measure',
        title: 'Medir Planos',
        desc: 'Mide distancias y áreas a escala en planos técnicos.',
        category: 'advanced',
        keywords: 'medir planos escala distancias areas metros aec arquitectura',
        icon: <Ruler className="w-6 h-6 text-sky-600" />,
        iconBoxClass: 'bg-sky-500/12 border-sky-500/25',
        run: (force) =>
          onLaunchQuickWorkflow({
            ribbon: 'measure',
            tool: 'measure-distance',
            forcePickFile: force,
          }),
      },
      {
        id: 'markdown',
        title: 'Markdown a PDF',
        desc: 'Escribe texto con formato y genera un PDF al instante.',
        category: 'convert',
        keywords: 'markdown texto a pdf crear escribir documento',
        icon: <FileCode2 className="w-6 h-6 text-purple-600" />,
        iconBoxClass: 'bg-purple-500/12 border-purple-500/25',
        run: () => onOpenMarkdownCreator(),
      },
      {
        id: 'collab',
        title: 'Sala en Vivo P2P',
        desc: 'Revisa y comenta un PDF en equipo sin servidores.',
        category: 'advanced',
        keywords: 'colaborar sala p2p vivo equipo compartir comentar',
        icon: <Users className="w-6 h-6 text-fuchsia-600" />,
        iconBoxClass: 'bg-fuchsia-500/12 border-fuchsia-500/25',
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'ai', rightPanel: 'collab', forcePickFile: force }),
      },
    ],
    [onImagesToPdfPicker, onLaunchQuickWorkflow, onOpenMarkdownCreator, onQuickMergePdfsPicker]
  );

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return toolCards.filter((card) => {
      const matchesCat = selectedCategory === 'all' || card.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      const activeSeoCard = useMemo(
    () => (activeSeoRoute ? toolCards.find((c) => c.id === activeSeoRoute.toolId) || null : null),
    [activeSeoRoute, toolCards]
  );

  return (
        card.title.toLowerCase().includes(q) ||
        card.desc.toLowerCase().includes(q) ||
        card.keywords.includes(q)
      );
    });
  }, [toolCards, selectedCategory, searchQuery]);

  const activeSeoCard = useMemo(
    () => (activeSeoRoute ? toolCards.find((c) => c.id === activeSeoRoute.toolId) || null : null),
    [activeSeoRoute, toolCards]
  );

  return (
    <div className="flex-1 overflow-y-auto bg-app-canvas px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
      <div className="max-w-6xl mx-auto space-y-5 sm:space-y-6 pb-8">
        {/* Compact Top Bar: Privacy + Themes + PWA Install */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold bg-emerald-500/15 text-emerald-700 border border-emerald-500/25">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              100% Privado · Sin Nube
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium bg-app-panel text-app-sec border border-app-border">
              {isOnline ? (
                <Wifi className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-amber-600" />
              )}
              {isOnline ? 'Sin límites' : 'Modo Offline'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'daylight' as const, label: 'Claro', dot: '#dbeafe' },
              { id: 'sand' as const, label: 'Crema', dot: '#efe7d6' },
              { id: 'twilight' as const, label: 'Oscuro', dot: '#2b3854' },
            ].map((th) => (
              <button
                key={th.id}
                type="button"
                onClick={() => onChangeTheme(th.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all ${
                  uiTheme === th.id
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                    : 'bg-app-panel text-app-sec border-app-border hover:bg-app-hover'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-black/20"
                  style={{ backgroundColor: th.dot }}
                />
                {th.label}
              </button>
            ))}

            {canInstallPwa && (
              <button
                type="button"
                onClick={onInstallPwa}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-2xs"
              >
                <MonitorDown className="w-3.5 h-3.5" /> Instalar App
              </button>
            )}
          </div>
        </div>

        {/* Clean Centered iLovePDF-Style Hero */}
        <section className="relative overflow-hidden rounded-3xl bg-app-panel border border-app-border shadow-xs px-4 py-6 sm:px-8 sm:py-8 text-center">
          <div className="absolute -right-20 -top-20 w-64 h-64 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />
          <div className="absolute -left-20 -bottom-20 w-64 h-64 rounded-full bg-rose-500/8 blur-3xl pointer-events-none" />

          <div className="relative max-w-2xl mx-auto space-y-4">
            {activeSeoRoute && (
              <div className="flex justify-center">
                <a
                  href="/"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigateSeoPath('/');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-app-card hover:bg-app-hover border border-app-border text-xs font-semibold text-app-sec hover:text-app-text transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Ver todas las herramientas
                </a>
              </div>
            )}

            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-app-text">
              {activeSeoRoute ? activeSeoRoute.h1 : '¿Qué quieres hacer con tu PDF hoy?'}
            </h1>
            <p className="text-xs sm:text-sm text-app-sec leading-relaxed">
              {activeSeoRoute
                ? activeSeoRoute.subtitle
                : 'Elige una herramienta abajo o abre directamente tu archivo. Todo se procesa en tu dispositivo, sin subir nada a internet y sin límites.'}
            </p>

            {/* Primary CTA + Quick Search */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (activeSeoCard) {
                    activeSeoCard.run(shouldForcePick);
                  } else {
                    onOpenFilePicker();
                  }
                }}
                className="px-6 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.99] text-white text-sm font-bold shadow-md shadow-indigo-600/20 transition-all flex items-center justify-center gap-2 shrink-0"
              >
                <FolderOpen className="w-4 h-4" />
                {activeSeoRoute ? activeSeoRoute.ctaLabel : 'Seleccionar archivo PDF'}
              </button>

              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-app-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar herramienta (ej. unir, word, firmar, ocr)..."
                  className="w-full pl-10 pr-8 py-3 rounded-2xl bg-app-card border border-app-border text-xs sm:text-sm text-app-text placeholder:text-app-muted focus:outline-none focus:border-indigo-500 transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-app-muted hover:text-app-text"
                    aria-label="Limpiar búsqueda"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="text-[11px] text-app-muted">
              También puedes arrastrar y soltar cualquier archivo <strong>.PDF</strong>, imagen o bóveda <strong>.AES256</strong> en cualquier lugar de la pantalla.
            </div>
          </div>
        </section>

        {/* Active Open Tabs Bar (if user already has files open) */}
        {openTabs.length > 0 && (
          <section className="rounded-2xl bg-app-panel border border-indigo-500/25 p-3.5 sm:p-4 shadow-2xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-app-text">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                <span>Abiertos ahora ({openTabs.length})</span>
              </div>
              <div className="flex items-center gap-1 bg-app-card p-1 rounded-xl border border-app-border text-[11px]">
                <button
                  type="button"
                  onClick={() => setTargetMode('current')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                    targetMode === 'current'
                      ? 'bg-indigo-600 text-white'
                      : 'text-app-sec hover:text-app-text'
                  }`}
                >
                  Usar abierto
                </button>
                <button
                  type="button"
                  onClick={() => setTargetMode('new')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                    targetMode === 'new'
                      ? 'bg-indigo-600 text-white'
                      : 'text-app-sec hover:text-app-text'
                  }`}
                >
                  Elegir archivo nuevo
                </button>
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-0.5">
              {openTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectOpenTab(t.id)}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-app-card hover:bg-app-hover border border-app-border transition-colors shrink-0 text-left max-w-[260px]"
                >
                  <div className="w-7 h-7 rounded-lg bg-indigo-600/15 text-indigo-600 flex items-center justify-center font-bold text-[10px] shrink-0">
                    PDF
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-app-text truncate">{t.name}</div>
                    <div className="text-[10px] text-app-muted">{t.pageCount} págs · Continuar →</div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* iLovePDF-Style Category Filter Pills */}
        <section className="space-y-3.5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-4 py-2 rounded-full text-xs font-semibold border whitespace-nowrap transition-all ${
                  selectedCategory === cat.id
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-app-panel text-app-sec border-app-border hover:bg-app-hover hover:text-app-text'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Main Task Cards Grid */}
          {filteredTools.length === 0 ? (
            <div className="rounded-2xl bg-app-panel border border-app-border p-8 text-center space-y-2">
              <div className="text-sm font-bold text-app-text">No encontramos esa herramienta</div>
              <p className="text-xs text-app-sec">
                Prueba con otra palabra como <strong>unir</strong>, <strong>editar</strong>,{' '}
                <strong>word</strong>, <strong>firmar</strong> o <strong>ocr</strong>.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                }}
                className="mt-2 px-4 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
              >
                Ver todas las herramientas
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {filteredTools.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => card.run(shouldForcePick)}
                  className="group relative text-left p-4 sm:p-5 rounded-2xl bg-app-panel hover:bg-app-hover border border-app-border hover:border-indigo-500/40 shadow-2xs hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 transition-all flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${card.iconBoxClass}`}
                    >
                      {card.icon}
                    </div>
                    {card.badge && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${card.badgeColor}`}
                      >
                        {card.badge}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="text-sm font-bold text-app-text group-hover:text-indigo-600 transition-colors leading-snug">
                      {card.title}
                    </div>
                    <p className="text-[11px] sm:text-xs text-app-sec leading-relaxed line-clamp-2">
                      {card.desc}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Bottom Section: Recent Documents + Quick Templates */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
          {/* Quick Templates */}
          <div className="rounded-2xl bg-app-panel border border-app-border p-4 sm:p-5 space-y-3 shadow-2xs">
            <h2 className="text-xs sm:text-sm font-bold text-app-text flex items-center gap-2">
              <FilePlus2 className="w-4 h-4 text-indigo-600" />
              <span>Crear PDF nuevo desde cero</span>
            </h2>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => onCreateTemplate('blank')}
                className="p-3 rounded-xl bg-app-card hover:bg-app-hover border border-app-border text-left transition-colors"
              >
                <div className="font-semibold text-app-text">PDF en Blanco</div>
                <div className="text-[11px] text-app-muted mt-0.5">Hoja A4 lista para escribir</div>
              </button>
              <button
                type="button"
                onClick={() => onCreateTemplate('invoice')}
                className="p-3 rounded-xl bg-app-card hover:bg-app-hover border border-app-border text-left transition-colors"
              >
                <div className="font-semibold text-app-text">Factura Comercial</div>
                <div className="text-[11px] text-app-muted mt-0.5">Plantilla con tabla de IVA</div>
              </button>
              <button
                type="button"
                onClick={() => onCreateTemplate('nda')}
                className="p-3 rounded-xl bg-app-card hover:bg-app-hover border border-app-border text-left transition-colors"
              >
                <div className="font-semibold text-app-text">Contrato NDA</div>
                <div className="text-[11px] text-app-muted mt-0.5">Acuerdo confidencialidad</div>
              </button>
              <button
                type="button"
                onClick={() => onCreateTemplate('grid')}
                className="p-3 rounded-xl bg-app-card hover:bg-app-hover border border-app-border text-left transition-colors"
              >
                <div className="font-semibold text-app-text">Hoja Técnica</div>
                <div className="text-[11px] text-app-muted mt-0.5">Cuadrícula A4 ingeniería</div>
              </button>
            </div>
          </div>

          {/* Recent Documents */}
          <div className="rounded-2xl bg-app-panel border border-app-border p-4 sm:p-5 space-y-3 shadow-2xs">
            <h2 className="text-xs sm:text-sm font-bold text-app-text flex items-center gap-2">
              <Clock className="w-4 h-4 text-teal-600" />
              <span>Documentos Recientes (en tu dispositivo)</span>
            </h2>

            {recentDocs.length === 0 ? (
              <div className="rounded-xl bg-app-card border border-dashed border-app-border p-5 text-center text-xs text-app-muted">
                Aquí aparecerán los últimos PDFs que abras para que puedas retomarlos en 1 toque.
              </div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {recentDocs.map((doc) => (
                  <div
                    key={doc.name}
                    onClick={() => onOpenRecentDoc(doc)}
                    className="group flex items-center justify-between p-2.5 rounded-xl bg-app-card hover:bg-app-hover border border-app-border transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FileText className="w-4 h-4 text-teal-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-app-text truncate">{doc.name}</div>
                        <div className="text-[11px] text-app-muted">
                          {doc.pageCount} págs · {Math.max(1, Math.round(doc.byteLength / 1024))} KB ·{' '}
                          {doc.lastOpenedAt}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveRecentDoc(doc.name);
                      }}
                      className="p-1.5 rounded-lg text-app-muted hover:text-rose-600 hover:bg-rose-500/10"
                      title="Quitar de recientes"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Clean SEO FAQ & Direct Tool Links Footer */}
        <section className="rounded-2xl bg-app-panel border border-app-border p-4 sm:p-6 space-y-5 shadow-2xs">
          <div className="space-y-2">
            <h2 className="text-sm font-bold text-app-text flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-indigo-600" />
              <span>Preguntas Frecuentes sobre WICER PDF</span>
            </h2>
            <div className="divide-y divide-app-border rounded-xl border border-app-border bg-app-card overflow-hidden">
              {[
                {
                  q: '¿Es gratis editar PDFs en WICER PDF?',
                  a: 'Sí. WICER PDF es 100% gratuito, sin registro, sin marcas de agua y sin límite de archivos o tamaño.',
                },
                {
                  q: '¿Mis documentos se suben a algún servidor o nube?',
                  a: 'Nunca. Todo el procesamiento —editar texto, unir, dividir, convertir a Word o Excel, OCR, firmar y cifrar con contraseña— ocurre localmente dentro de tu propio navegador.',
                },
                {
                  q: '¿Cómo edito una factura o PDF escaneado sin dañar el diseño?',
                  a: 'Usa "Corregir Zona" (sin OCR) para tapar y reescribir solo el dato que quieres cambiar respetando el color de fondo original, o usa "OCR Escaneados" con 3 niveles de precisión.',
                },
                {
                  q: '¿Puedo usar WICER PDF desde el teléfono o sin internet?',
                  a: 'Sí. Está adaptado a pantallas de teléfono y puedes instalarlo como app (PWA) en Windows, Android o iPhone para trabajar incluso sin conexión.',
                },
              ].map((item) => (
                <details key={item.q} className="group">
                  <summary className="flex items-center justify-between gap-3 px-4 py-3 text-xs sm:text-sm font-semibold text-app-text cursor-pointer list-none hover:bg-app-hover transition-colors">
                    <span>{item.q}</span>
                    <ChevronDown className="w-4 h-4 text-app-muted shrink-0 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="px-4 pb-3.5 text-xs text-app-sec leading-relaxed">{item.a}</div>
                </details>
              ))}
            </div>
          </div>

          {/* Crawlable Direct Links to Dedicated Tool Pages */}
          <div className="pt-2 border-t border-app-border space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-app-muted">
              Accesos directos a herramientas PDF
            </div>
            <nav aria-label="Herramientas PDF" className="flex flex-wrap gap-2">
              {SEO_TOOL_ROUTES.map((r) => (
                <a
                  key={r.path}
                  href={r.path}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigateSeoPath(r.path);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`px-3 py-1 rounded-full text-xs border transition-colors ${
                    activeSeoRoute?.path === r.path
                      ? 'bg-indigo-600 text-white border-indigo-600 font-semibold'
                      : 'bg-app-card text-app-sec border-app-border hover:bg-app-hover hover:text-app-text'
                  }`}
                >
                  {r.shortLabel}
                </a>
              ))}
            </nav>
          </div>
        </section>
      </div>
    </div>
  );
};
