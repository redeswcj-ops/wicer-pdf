import React from 'react';
import {
  Bot,
  Clock,
  FileCode2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GitCompare,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Lock,
  MonitorDown,
  PenTool,
  Ruler,
  ScanText,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { DocumentTab, RecentDocEntry, RibbonTabId, ToolId, UiTheme } from '../types/pdf';

interface HomeWelcomeHubProps {
  openTabs: DocumentTab[];
  recentDocs: RecentDocEntry[];
  onSelectOpenTab: (tabId: string) => void;
  onOpenRecentDoc: (entry: RecentDocEntry) => void;
  onRemoveRecentDoc: (name: string) => void;
  onOpenFilePicker: () => void;
  onImagesToPdfPicker: () => void;
  onCreateTemplate: (tpl: 'blank' | 'invoice' | 'nda' | 'grid') => void;
  onOpenMarkdownCreator: () => void;
  onLoadDemoSuite: () => void;
  onLaunchQuickWorkflow: (opts: { ribbon: RibbonTabId; tool?: ToolId; modal?: 'ocr' | 'signature' | 'compare' }) => void;
  uiTheme: UiTheme;
  onChangeTheme: (t: UiTheme) => void;
  isOnline: boolean;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
}

export const HomeWelcomeHub: React.FC<HomeWelcomeHubProps> = ({
  openTabs,
  recentDocs,
  onSelectOpenTab,
  onOpenRecentDoc,
  onRemoveRecentDoc,
  onOpenFilePicker,
  onImagesToPdfPicker,
  onCreateTemplate,
  onOpenMarkdownCreator,
  onLoadDemoSuite,
  onLaunchQuickWorkflow,
  uiTheme,
  onChangeTheme,
  isOnline,
  canInstallPwa,
  onInstallPwa,
}) => {
  const quickTools = [
    {
      title: 'Editar Texto PDF Nativo',
      desc: 'Modifica frases, fuentes y cifras existentes directamente sobre el PDF.',
      icon: <Type className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
      bg: 'bg-indigo-500/10 border-indigo-500/20',
      run: () => onLaunchQuickWorkflow({ ribbon: 'edit', tool: 'edit-native-text' }),
    },
    {
      title: 'Firmar (eSign) y Sello SHA-256',
      desc: 'Firma manuscrita, caligráfica o recorta foto de tu firma en papel.',
      icon: <PenTool className="w-5 h-5 text-emerald-600" />,
      bg: 'bg-emerald-500/10 border-emerald-500/20',
      run: () => onLaunchQuickWorkflow({ ribbon: 'protect', modal: 'signature' }),
    },
    {
      title: 'Cifrado AES-256 y Censura RGPD',
      desc: 'Protege con contraseña o detecta y borra NIF, IBAN, emails y tarjetas.',
      icon: <KeyRound className="w-5 h-5 text-rose-600" />,
      bg: 'bg-rose-500/10 border-rose-500/20',
      run: () => onLaunchQuickWorkflow({ ribbon: 'protect' }),
    },
    {
      title: 'Convertir a Word y Excel + Gráficos',
      desc: 'Exporta a .docx o extrae tablas editables con gráficos en vivo a .xlsx.',
      icon: <FileSpreadsheet className="w-5 h-5 text-teal-600" />,
      bg: 'bg-teal-500/10 border-teal-500/20',
      run: () => onLaunchQuickWorkflow({ ribbon: 'convert' }),
    },
    {
      title: 'OCR Local Multilingüe',
      desc: 'Convierte documentos escaneados o imágenes en texto editable (ES/EN).',
      icon: <ScanText className="w-5 h-5 text-violet-600" />,
      bg: 'bg-violet-500/10 border-violet-500/20',
      run: () => onLaunchQuickWorkflow({ ribbon: 'convert', modal: 'ocr' }),
    },
    {
      title: 'Organizar, Fusionar y Dividir',
      desc: 'Une varios PDFs, reordena páginas, añade marcas de agua y foliado Bates.',
      icon: <Layers className="w-5 h-5 text-amber-600" />,
      bg: 'bg-amber-500/10 border-amber-500/20',
      run: () => onLaunchQuickWorkflow({ ribbon: 'organize' }),
    },
    {
      title: 'Planos AEC y Comparador Diff',
      desc: 'Mide distancias y áreas m² a escala o compara dos versiones de un PDF.',
      icon: <Ruler className="w-5 h-5 text-sky-600" />,
      bg: 'bg-sky-500/10 border-sky-500/20',
      run: () => onLaunchQuickWorkflow({ ribbon: 'measure', modal: 'compare' }),
    },
    {
      title: 'IA Local, Mapas Mentales y Sala P2P',
      desc: 'Resumen ejecutivo sin nube, auditoría legal y colaboración WebRTC en vivo.',
      icon: <Bot className="w-5 h-5 text-fuchsia-600" />,
      bg: 'bg-fuchsia-500/10 border-fuchsia-500/20',
      run: () => onLaunchQuickWorkflow({ ribbon: 'ai' }),
    },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-app-canvas px-4 sm:px-8 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Hero Welcome Card */}
        <section className="relative overflow-hidden rounded-3xl bg-app-panel border border-app-border shadow-sm p-6 sm:p-8">
          <div className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />
          <div className="absolute -left-12 -bottom-16 w-56 h-56 rounded-full bg-teal-500/10 blur-3xl pointer-events-none" />

          <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-600 text-white shadow-xs">
                  <Sparkles className="w-3.5 h-3.5" /> WICER PDF Studio
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-700 border border-emerald-500/25">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> 100% Privacidad Local Zero-Cloud
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-app-card text-app-sec border border-app-border">
                  {isOnline ? <Wifi className="w-3.5 h-3.5 text-emerald-600" /> : <WifiOff className="w-3.5 h-3.5 text-amber-600" />}
                  {isOnline ? 'Conectado · PWA Lista' : 'Modo Offline Activo'}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-app-text">
                Todo el poder de un editor PDF profesional, más ligero y privado.
              </h1>
              <p className="text-sm text-app-sec leading-relaxed">
                Abre, edita texto nativo, firma, cifra con <strong>AES-256-GCM</strong>, convierte a Word/Excel, ejecuta <strong>OCR local</strong>, mide planos a escala o colabora en tiempo real P2P sin subir tus archivos a servidores de terceros.
              </p>

              {/* Pleasant Theme Switcher right on Home */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs font-medium text-app-muted">Ambiente visual:</span>
                {[
                  { id: 'daylight' as const, label: 'Claro Zafiro', dot: '#dbeafe' },
                  { id: 'sand' as const, label: 'Crema Cálido', dot: '#efe7d6' },
                  { id: 'twilight' as const, label: 'Oscuro Suave', dot: '#2b3854' },
                ].map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => onChangeTheme(th.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-all ${
                      uiTheme === th.id
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-app-card text-app-sec border-app-border hover:bg-app-hover'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full border border-black/20" style={{ backgroundColor: th.dot }} />
                    {th.label}
                  </button>
                ))}

                {canInstallPwa && (
                  <button
                    type="button"
                    onClick={onInstallPwa}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs"
                  >
                    <MonitorDown className="w-3.5 h-3.5" /> Instalar en Escritorio Windows
                  </button>
                )}
              </div>
            </div>

            {/* Interactive Drop & Open Action Card */}
            <div className="lg:w-80 shrink-0 rounded-2xl bg-app-card border-2 border-dashed border-app-borderstrong p-5 flex flex-col items-center text-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-indigo-600/15 text-indigo-600 flex items-center justify-center">
                <FolderOpen className="w-6 h-6" />
              </div>
              <div>
                <div className="text-sm font-bold text-app-text">Arrastra tu PDF o Imagen aquí</div>
                <div className="text-xs text-app-muted mt-0.5">Soporta .PDF, bóvedas .AES256, .PNG y .JPG</div>
              </div>
              <button
                type="button"
                onClick={onOpenFilePicker}
                className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm transition-colors flex items-center justify-center gap-2"
              >
                <FolderOpen className="w-4 h-4" /> Seleccionar Archivo PDF
              </button>
              <div className="grid grid-cols-2 gap-2 w-full">
                <button
                  type="button"
                  onClick={() => onCreateTemplate('blank')}
                  className="py-1.5 px-2.5 rounded-lg bg-app-panel hover:bg-app-hover border border-app-border text-xs font-medium text-app-text flex items-center justify-center gap-1"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-emerald-600" /> PDF Blanco
                </button>
                <button
                  type="button"
                  onClick={onLoadDemoSuite}
                  className="py-1.5 px-2.5 rounded-lg bg-app-panel hover:bg-app-hover border border-app-border text-xs font-medium text-app-text flex items-center justify-center gap-1"
                  title="Abrir documento de demostración de 4 páginas (contrato, finanzas, plano AEC y formulario)"
                >
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> Demo 4 Págs
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Currently Open Tabs OR Recent Documents */}
        {(openTabs.length > 0 || recentDocs.length > 0) && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {openTabs.length > 0 && (
              <div className="rounded-2xl bg-app-panel border border-app-border p-5 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-app-text flex items-center gap-2">
                    <FileText className="w-4 h-4 text-indigo-600" />
                    <span>Documentos Abiertos en esta Sesión ({openTabs.length})</span>
                  </h2>
                </div>
                <div className="space-y-2">
                  {openTabs.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectOpenTab(t.id)}
                      className="w-full flex items-center justify-between p-3 rounded-xl bg-app-card hover:bg-app-hover border border-app-border transition-colors text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-indigo-600/15 text-indigo-600 flex items-center justify-center shrink-0 font-bold text-xs">
                          PDF
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-app-text truncate">{t.name}</div>
                          <div className="text-[11px] text-app-muted">
                            {t.pageCount} páginas · {t.objects.length} anotaciones
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-indigo-600 shrink-0">Continuar →</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {recentDocs.length > 0 && (
              <div className="rounded-2xl bg-app-panel border border-app-border p-5 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-app-text flex items-center gap-2">
                    <Clock className="w-4 h-4 text-teal-600" />
                    <span>Documentos Recientes (Guardados en tu Equipo)</span>
                  </h2>
                </div>
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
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
                            {doc.pageCount} págs · {Math.max(1, Math.round(doc.byteLength / 1024))} KB · {doc.lastOpenedAt}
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
              </div>
            )}
          </section>
        )}

        {/* Categorized Quick Tool Cards */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-app-text">Herramientas Principales de WICER PDF</h2>
            <span className="text-xs text-app-muted">
              Selecciona cualquier herramienta para abrir un PDF directamente en ese modo
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {quickTools.map((qt) => (
              <button
                key={qt.title}
                type="button"
                onClick={qt.run}
                className="text-left p-4 rounded-2xl bg-app-panel hover:bg-app-hover border border-app-border shadow-2xs transition-all group flex flex-col gap-2.5"
              >
                <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${qt.bg}`}>
                  {qt.icon}
                </div>
                <div>
                  <div className="text-xs font-bold text-app-text group-hover:text-indigo-600 transition-colors">
                    {qt.title}
                  </div>
                  <p className="text-[11px] text-app-sec leading-relaxed mt-1">{qt.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Instant Templates & Creation Tools + System Info Footer */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 rounded-2xl bg-app-panel border border-app-border p-5 space-y-3 shadow-2xs">
            <h2 className="text-sm font-bold text-app-text">Crear Nuevo PDF desde Plantilla o Formato</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => onCreateTemplate('invoice')}
                className="p-3 rounded-xl bg-app-card hover:bg-app-hover border border-app-border text-left space-y-1"
              >
                <FileText className="w-4 h-4 text-indigo-600" />
                <div className="font-semibold text-app-text">Factura Comercial</div>
                <div className="text-[11px] text-app-muted">Con tabla de IVA lista</div>
              </button>

              <button
                type="button"
                onClick={() => onCreateTemplate('nda')}
                className="p-3 rounded-xl bg-app-card hover:bg-app-hover border border-app-border text-left space-y-1"
              >
                <Lock className="w-4 h-4 text-emerald-600" />
                <div className="font-semibold text-app-text">Contrato NDA</div>
                <div className="text-[11px] text-app-muted">Acuerdo confidencialidad</div>
              </button>

              <button
                type="button"
                onClick={() => onCreateTemplate('grid')}
                className="p-3 rounded-xl bg-app-card hover:bg-app-hover border border-app-border text-left space-y-1"
              >
                <Ruler className="w-4 h-4 text-sky-600" />
                <div className="font-semibold text-app-text">Hoja Ingeniería</div>
                <div className="text-[11px] text-app-muted">Cuadrícula técnica A4</div>
              </button>

              <button
                type="button"
                onClick={onImagesToPdfPicker}
                className="p-3 rounded-xl bg-app-card hover:bg-app-hover border border-app-border text-left space-y-1"
              >
                <ImageIcon className="w-4 h-4 text-amber-600" />
                <div className="font-semibold text-app-text">Imágenes a PDF</div>
                <div className="text-[11px] text-app-muted">Une PNG / JPG en un PDF</div>
              </button>

              <button
                type="button"
                onClick={onOpenMarkdownCreator}
                className="p-3 rounded-xl bg-app-card hover:bg-app-hover border border-app-border text-left space-y-1"
              >
                <FileCode2 className="w-4 h-4 text-violet-600" />
                <div className="font-semibold text-app-text">Markdown a PDF</div>
                <div className="text-[11px] text-app-muted">Escribe y compila al vuelo</div>
              </button>

              <button
                type="button"
                onClick={onLoadDemoSuite}
                className="p-3 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/15 border border-indigo-500/25 text-left space-y-1"
              >
                <GitCompare className="w-4 h-4 text-indigo-600" />
                <div className="font-semibold text-app-text">Dossier Demo Pro</div>
                <div className="text-[11px] text-app-sec">4 págs para probar todo</div>
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-app-panel border border-app-border p-5 space-y-3 shadow-2xs text-xs">
            <h2 className="text-sm font-bold text-app-text flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" />
              <span>Información y Atajos Rápidos</span>
            </h2>
            <ul className="space-y-2 text-app-sec">
              <li className="flex items-center justify-between">
                <span>Zoom fluido sobre el PDF</span>
                <kbd className="px-2 py-0.5 rounded bg-app-card border border-app-border font-mono text-[11px] text-app-text">
                  Ctrl + Rueda
                </kbd>
              </li>
              <li className="flex items-center justify-between">
                <span>Paleta de 30+ comandos</span>
                <kbd className="px-2 py-0.5 rounded bg-app-card border border-app-border font-mono text-[11px] text-app-text">
                  Ctrl + K
                </kbd>
              </li>
              <li className="flex items-center justify-between">
                <span>Deshacer / Rehacer cambios</span>
                <kbd className="px-2 py-0.5 rounded bg-app-card border border-app-border font-mono text-[11px] text-app-text">
                  Ctrl + Z / Y
                </kbd>
              </li>
              <li className="flex items-center justify-between">
                <span>Restablecer Zoom 100%</span>
                <kbd className="px-2 py-0.5 rounded bg-app-card border border-app-border font-mono text-[11px] text-app-text">
                  Ctrl + 0
                </kbd>
              </li>
            </ul>
            <div className="pt-2 border-t border-app-border text-[11px] text-app-muted leading-relaxed">
              Tus archivos nunca abandonan tu navegador: el cifrado, la IA local, el OCR y la exportación a Office corren íntegramente en memoria local.
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
