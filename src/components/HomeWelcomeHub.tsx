import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  Eraser,
  EyeOff,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Hash,
  Image as ImageIcon,
  Layers,
  Lock,
  LucideIcon,
  MonitorDown,
  PenTool,
  Plus,
  Ruler,
  ScanText,
  Scissors,
  Search,
  ShieldCheck,
  Type,
  Users,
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
import { isWicerAes256Vault } from '../services/encryptionEngine';
import { loadPdfProxy, renderPdfPageToDataUrl } from '../services/pdfEngine';
import { looksEncrypted } from '../services/unlockPdf';
import { Logo, ThemeSwitch } from './ui';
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
  keepLockedRecents: boolean;
  onChangeKeepLockedRecents: (keep: boolean) => void;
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
  Icon: LucideIcon;
  run: (forcePickFile: boolean) => void;
}

const CATEGORIES: Array<{ id: ToolCategory; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'edit', label: 'Editar y firmar' },
  { id: 'organize', label: 'Organizar' },
  { id: 'convert', label: 'Convertir' },
  { id: 'security', label: 'Seguridad' },
  { id: 'advanced', label: 'Avanzado' },
];

const FAQ = [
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
    a: 'Usa "Corregir una zona" para tapar y reescribir solo el dato que quieres cambiar respetando el color de fondo original, o usa "Reconocer texto (OCR)" con 3 niveles de precisión.',
  },
  {
    q: '¿Puedo usar WICER PDF desde el teléfono o sin internet?',
    a: 'Sí. Está adaptado a pantallas de teléfono y puedes instalarlo como app (PWA) en Windows, Android o iPhone para trabajar incluso sin conexión.',
  },
];

const TEMPLATES = [
  { id: 'blank', title: 'En blanco', desc: 'Hoja A4 vacía' },
  { id: 'invoice', title: 'Factura', desc: 'Tabla con IVA' },
  { id: 'nda', title: 'Contrato', desc: 'Confidencialidad' },
  { id: 'grid', title: 'Hoja técnica', desc: 'Cuadrícula A4' },
] as const;

/** Sin tildes ni mayúsculas, para que «contrasena» encuentre «contraseña». */
const normalize = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export const HomeWelcomeHub: React.FC<HomeWelcomeHubProps> = ({
  openTabs,
  recentDocs,
  activeSeoRoute,
  onNavigateSeoPath,
  onSelectOpenTab,
  onOpenRecentDoc,
  onRemoveRecentDoc,
  keepLockedRecents,
  onChangeKeepLockedRecents,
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
        desc: 'Junta varios archivos en uno solo.',
        category: 'organize',
        keywords: 'unir juntar fusionar combinar merge varios pdf',
        Icon: Layers,
        run: () => onQuickMergePdfsPicker(),
      },
      {
        id: 'edit-text',
        title: 'Editar texto',
        desc: 'Toca cualquier texto o cifra y cámbialo.',
        category: 'edit',
        keywords: 'editar texto modificar cambiar escribir nativo',
        Icon: Type,
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'edit', tool: 'edit-native-text', forcePickFile: force }),
      },
      {
        id: 'patch-zone',
        title: 'Corregir una zona',
        desc: 'Tapa y reescribe un dato en facturas o escaneos.',
        category: 'edit',
        keywords: 'corregir zona tapar borrar reescribir factura escaneo sin ocr parche',
        Icon: Eraser,
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'edit', tool: 'patch-text', forcePickFile: force }),
      },
      {
        id: 'split-organize',
        title: 'Dividir y organizar',
        desc: 'Extrae, reordena, gira o elimina páginas.',
        category: 'organize',
        keywords: 'dividir separar extraer rotar eliminar paginas organizar',
        Icon: Scissors,
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'organize', modal: 'organizer', forcePickFile: force }),
      },
      {
        id: 'pdf-to-word',
        title: 'PDF a Word',
        desc: 'Convierte tu PDF en un documento .docx.',
        category: 'convert',
        keywords: 'pdf a word docx convertir exportar documento',
        Icon: FileText,
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'convert', autoExport: 'word', forcePickFile: force }),
      },
      {
        id: 'pdf-to-excel',
        title: 'PDF a Excel',
        desc: 'Pasa tablas y cifras a una hoja .xlsx.',
        category: 'convert',
        keywords: 'pdf a excel xlsx tablas datos hoja calculo',
        Icon: FileSpreadsheet,
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'convert', autoExport: 'excel', forcePickFile: force }),
      },
      {
        id: 'images-to-pdf',
        title: 'Fotos a PDF',
        desc: 'Reúne imágenes JPG o PNG en un PDF.',
        category: 'convert',
        keywords: 'imagenes fotos jpg png a pdf convertir crear',
        Icon: ImageIcon,
        run: () => onImagesToPdfPicker(),
      },
      {
        id: 'pdf-to-images',
        title: 'PDF a imágenes',
        desc: 'Guarda cada página como imagen PNG.',
        category: 'convert',
        keywords: 'pdf a imagenes png jpg fotos zip exportar',
        Icon: FileImage,
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'convert', autoExport: 'images', forcePickFile: force }),
      },
      {
        id: 'ocr',
        title: 'Reconocer texto (OCR)',
        desc: 'Haz seleccionable el texto de un escaneo.',
        category: 'convert',
        keywords: 'ocr reconocer texto escaneado imagen foto lectura',
        Icon: ScanText,
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'convert', modal: 'ocr', forcePickFile: force }),
      },
      {
        id: 'sign',
        title: 'Firmar PDF',
        desc: 'Dibuja, escribe o sube tu firma.',
        category: 'edit',
        keywords: 'firmar firma electronica esign rubrica contrato',
        Icon: PenTool,
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'protect', modal: 'signature', forcePickFile: force }),
      },
      {
        id: 'protect',
        title: 'Proteger PDF',
        desc: 'Ponle contraseña con cifrado AES-256.',
        category: 'security',
        keywords: 'proteger contraseña clave password cifrar bloquear seguridad aes',
        Icon: Lock,
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'protect', openEncryptModal: true, forcePickFile: force }),
      },
      {
        id: 'redact',
        title: 'Censurar datos',
        desc: 'Elimina cédulas, cuentas o correos del archivo.',
        category: 'security',
        keywords: 'censurar tapar tachar datos privados rgpd pii confidencial',
        Icon: EyeOff,
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'protect', tool: 'redact-area', forcePickFile: force }),
      },
      {
        id: 'watermark',
        title: 'Marca de agua',
        desc: 'Añade marca de agua, encabezado o numeración.',
        category: 'organize',
        keywords: 'marca de agua numerar paginas encabezado pie bates sello',
        Icon: Hash,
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
        desc: 'Encuentra los cambios entre dos versiones.',
        category: 'advanced',
        keywords: 'comparar diferencias diff dos versiones cambios',
        Icon: GitCompare,
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'measure', modal: 'compare', forcePickFile: force }),
      },
      {
        id: 'measure',
        title: 'Medir planos',
        desc: 'Mide distancias y áreas a escala.',
        category: 'advanced',
        keywords: 'medir planos escala distancias areas metros aec arquitectura',
        Icon: Ruler,
        run: (force) =>
          onLaunchQuickWorkflow({
            ribbon: 'measure',
            tool: 'measure-distance',
            forcePickFile: force,
          }),
      },
      {
        id: 'markdown',
        title: 'Texto a PDF',
        desc: 'Escribe con formato Markdown y crea un PDF.',
        category: 'convert',
        keywords: 'markdown texto a pdf crear escribir documento',
        Icon: FileCode2,
        run: () => onOpenMarkdownCreator(),
      },
      {
        id: 'collab',
        title: 'Revisar en equipo',
        desc: 'Comenta un PDF en directo con otra persona.',
        category: 'advanced',
        keywords: 'colaborar sala p2p vivo equipo compartir comentar',
        Icon: Users,
        run: (force) =>
          onLaunchQuickWorkflow({ ribbon: 'ai', rightPanel: 'collab', forcePickFile: force }),
      },
    ],
    [onImagesToPdfPicker, onLaunchQuickWorkflow, onOpenMarkdownCreator, onQuickMergePdfsPicker]
  );

  const filteredTools = useMemo(() => {
    const q = normalize(searchQuery.trim());
    return toolCards.filter((card) => {
      const matchesCat = selectedCategory === 'all' || card.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        normalize(card.title).includes(q) ||
        normalize(card.desc).includes(q) ||
        normalize(card.keywords).includes(q)
      );
    });
  }, [toolCards, selectedCategory, searchQuery]);

  const activeSeoCard = useMemo(
    () => (activeSeoRoute ? toolCards.find((c) => c.id === activeSeoRoute.toolId) || null : null),
    [activeSeoRoute, toolCards]
  );

  return (
    <div className="flex-1 overflow-y-auto bg-app-canvas">
      <header className="bar sticky top-0 z-20 border-b border-app-border">
        <div className="max-w-6xl mx-auto h-14 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Logo />
            <span className="text-base font-semibold tracking-tight">WICER PDF</span>
          </div>
          <div className="flex items-center gap-2">
            {canInstallPwa && (
              <button type="button" onClick={onInstallPwa} className="btn btn-secondary max-sm:px-3">
                <MonitorDown className="w-4 h-4" />
                <span className="max-sm:hidden">Instalar app</span>
                <span className="sm:hidden">Instalar</span>
              </button>
            )}
            <ThemeSwitch value={uiTheme} onChange={onChangeTheme} />
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pb-16">
        <section className="pt-10 sm:pt-16 pb-10 sm:pb-12 text-center">
          {activeSeoRoute && (
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                onNavigateSeoPath('/');
              }}
              className="inline-flex items-center gap-1 min-h-11 mb-2 text-sm text-app-accent hover:underline"
            >
              <ChevronLeft className="w-4 h-4" />
              Todas las herramientas
            </a>
          )}
          <h1 className="max-w-3xl mx-auto text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-[-0.03em] leading-[1.08] text-balance">
            {activeSeoRoute ? activeSeoRoute.h1 : 'Tus PDF, como los necesitas.'}
          </h1>
          <p className="max-w-xl mx-auto mt-4 text-base sm:text-lg text-app-sec leading-relaxed text-balance">
            {activeSeoRoute
              ? activeSeoRoute.subtitle
              : 'Edita, une, firma y convierte. Gratis, sin límites y sin que tus archivos salgan de este dispositivo.'}
          </p>

          {/* Soltar un archivo lo gestiona la app en toda la ventana */}
          <div className="max-w-2xl mx-auto mt-8 rounded-2xl border border-dashed border-app-borderstrong bg-app-panel px-6 py-9 sm:py-12">
            <button
              type="button"
              onClick={() => (activeSeoCard ? activeSeoCard.run(shouldForcePick) : onOpenFilePicker())}
              className="btn btn-primary h-12 px-7 text-base rounded-full max-w-full"
            >
              {activeSeoRoute ? activeSeoRoute.ctaLabel : 'Abrir un PDF'}
            </button>
            <p className="mt-3.5 text-sm text-app-muted">
              <span className="max-sm:hidden">o suéltalo en cualquier parte de esta página</span>
              <span className="sm:hidden">No se sube a ningún servidor</span>
            </p>
          </div>
          <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-app-muted">
            <ShieldCheck className="w-3.5 h-3.5" />
            {isOnline ? 'Todo se procesa en tu dispositivo' : 'Sin conexión: puedes seguir trabajando'}
          </p>
        </section>

        {openTabs.length > 0 && (
          <section className="pb-10">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <h2 className="text-xl font-semibold tracking-tight">Abiertos ahora</h2>
              <div role="group" aria-label="Dónde aplicar la herramienta" className="inline-flex p-0.5 rounded-lg bg-app-hover text-sm">
                {(
                  [
                    ['current', 'Usar abierto'],
                    ['new', 'Elegir otro archivo'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={targetMode === id}
                    onClick={() => setTargetMode(id)}
                    className={`h-8 max-md:h-11 px-3 rounded-md transition-colors ${
                      targetMode === id ? 'bg-app-panel text-app-text shadow-sm' : 'text-app-sec hover:text-app-text'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-1">
              {openTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectOpenTab(t.id)}
                  className="flex items-center gap-3 px-4 py-3 rounded-xl bg-app-panel hover:bg-app-hover border border-app-border transition-colors shrink-0 text-left max-w-[280px]"
                >
                  <FileText className="w-5 h-5 text-app-accent shrink-0" strokeWidth={1.75} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium truncate">{t.name}</span>
                    <span className="block text-xs text-app-muted">{pages(t.pageCount)}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {recentDocs.length > 0 && !activeSeoRoute && (
          <section className="pb-10">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <h2 className="text-xl font-semibold tracking-tight">Recientes</h2>
              <label className="flex items-center gap-2 max-md:min-h-[44px] text-sm text-app-sec cursor-pointer">
                <input
                  type="checkbox"
                  checked={keepLockedRecents}
                  onChange={(e) => onChangeKeepLockedRecents(e.target.checked)}
                  className="w-4 h-4 accent-app-accent"
                />
                Incluir archivos con contraseña
              </label>
            </div>
            <ul className="flex gap-4 overflow-x-auto pb-2">
              {recentDocs.map((doc) => (
                <li key={doc.name} className="relative w-36 shrink-0">
                  <button type="button" onClick={() => onOpenRecentDoc(doc)} className="w-full text-left rounded-xl">
                    <RecentThumb doc={doc} />
                    <span className="block mt-2 text-sm font-medium truncate" title={doc.name}>
                      {doc.name}
                    </span>
                    <span className="block text-xs text-app-muted truncate">
                      {pages(doc.pageCount)} · {formatSize(doc.byteLength)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveRecentDoc(doc.name)}
                    aria-label={`Quitar ${doc.name} de recientes`}
                    title="Quitar de recientes"
                    className="btn-icon absolute top-1.5 right-1.5 !w-8 !h-8 max-md:!w-11 max-md:!h-11 !rounded-full floating"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-label="Herramientas" className="pb-12">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar -mx-4 px-4 md:mx-0 md:px-0 py-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={selectedCategory === cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`h-9 max-md:h-11 px-3.5 rounded-full text-sm whitespace-nowrap transition-colors ${
                    selectedCategory === cat.id
                      ? 'bg-app-text text-app-canvas font-medium'
                      : 'text-app-sec hover:bg-app-hover hover:text-app-text'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <div className="relative md:w-72 shrink-0">
              <Search className="w-4 h-4 text-app-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Buscar herramienta"
                placeholder="Buscar herramienta"
                className="field !bg-app-panel !pl-9 [&::-webkit-search-cancel-button]:hidden"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Borrar búsqueda"
                  className="btn-icon absolute right-0.5 top-1/2 -translate-y-1/2"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {filteredTools.length === 0 ? (
            <div className="rounded-xl bg-app-panel border border-app-border p-10 text-center">
              <p className="text-base font-medium">No hay ninguna herramienta con ese nombre</p>
              <p className="mt-1 text-sm text-app-sec">Prueba con «unir», «word» o «firmar».</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                }}
                className="btn btn-secondary mt-4"
              >
                Ver todas
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {filteredTools.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => card.run(shouldForcePick)}
                  className="flex flex-col items-start text-left p-4 sm:p-5 rounded-xl bg-app-panel border border-app-border hover:border-app-borderstrong hover:shadow-md transition-[border-color,box-shadow] duration-200"
                >
                  <card.Icon className="w-6 h-6 text-app-accent" strokeWidth={1.75} />
                  <span className="block mt-3.5 text-base font-medium leading-snug">{card.title}</span>
                  <span className="block mt-1 text-sm text-app-sec leading-snug">{card.desc}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="pb-12">
          <h2 className="mb-3 text-xl font-semibold tracking-tight">Empezar desde cero</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onCreateTemplate(t.id)}
                className="flex items-center gap-3 p-4 text-left rounded-xl bg-app-panel border border-app-border hover:border-app-borderstrong transition-colors"
              >
                <Plus className="w-5 h-5 text-app-accent shrink-0" strokeWidth={1.75} />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{t.title}</span>
                  <span className="block text-xs text-app-muted">{t.desc}</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="pb-10">
          <h2 className="mb-3 text-xl font-semibold tracking-tight">Preguntas frecuentes</h2>
          <div className="divide-y divide-app-border rounded-xl border border-app-border bg-app-panel overflow-hidden">
            {FAQ.map((item) => (
              <details key={item.q} className="group">
                <summary className="flex items-center justify-between gap-3 px-5 py-4 text-base font-medium cursor-pointer list-none [&::-webkit-details-marker]:hidden hover:bg-app-hover transition-colors">
                  <span>{item.q}</span>
                  <ChevronDown className="w-4 h-4 text-app-muted shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <p className="px-5 pb-5 max-w-3xl text-sm text-app-sec leading-relaxed">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <nav aria-label="Herramientas PDF" className="pt-6 border-t border-app-border flex flex-wrap gap-x-5 gap-y-1">
          {SEO_TOOL_ROUTES.map((r) => (
            <a
              key={r.path}
              href={r.path}
              aria-current={activeSeoRoute?.path === r.path ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault();
                onNavigateSeoPath(r.path);
                e.currentTarget.closest('.overflow-y-auto')?.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`inline-flex items-center min-h-8 max-md:min-h-11 text-sm hover:underline ${
                activeSeoRoute?.path === r.path ? 'text-app-text font-medium' : 'text-app-sec hover:text-app-text'
              }`}
            >
              {r.shortLabel}
            </a>
          ))}
        </nav>
      </main>
    </div>
  );
};

const pages = (n: number) => `${n} ${n === 1 ? 'página' : 'páginas'}`;
const formatSize = (b: number) =>
  b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;

/** Miniaturas ya dibujadas, por contenido, para no repetirlas al volver a la portada. */
const thumbCache = new WeakMap<Uint8Array, string>();

const RecentThumb: React.FC<{ doc: RecentDocEntry }> = ({ doc }) => {
  const [src, setSrc] = useState(() => thumbCache.get(doc.pdfBytes) ?? '');
  // Los que siguen cifrados no enseñan nada de su contenido
  const locked = useMemo(() => isWicerAes256Vault(doc.pdfBytes) || looksEncrypted(doc.pdfBytes), [doc.pdfBytes]);

  useEffect(() => {
    if (locked || thumbCache.has(doc.pdfBytes)) return;
    let cancelled = false;
    void (async () => {
      try {
        const proxy = await loadPdfProxy(doc.pdfBytes);
        const url = await renderPdfPageToDataUrl(proxy, 0, 0.45, 'image/jpeg');
        void proxy.loadingTask.destroy();
        thumbCache.set(doc.pdfBytes, url);
        if (!cancelled) setSrc(url);
      } catch {
        // Sin miniatura: queda el icono
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc.pdfBytes, locked]);

  return (
    <span className="flex items-center justify-center w-full h-44 rounded-xl overflow-hidden border border-app-border bg-app-panel">
      {src ? (
        <img src={src} alt="" className="w-full h-full object-cover object-top" />
      ) : locked ? (
        <Lock className="w-7 h-7 text-app-muted" strokeWidth={1.5} />
      ) : (
        <FileText className="w-7 h-7 text-app-muted" strokeWidth={1.5} />
      )}
    </span>
  );
};
