import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FilePlus2,
  GitCompare,
  Hash,
  Layers,
  Pause,
  PenTool,
  Play,
  RotateCcw,
  RotateCw,
  ScanText,
  Scissors,
  Search,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  BatesConfig,
  DocumentTab,
  HeaderFooterConfig,
  WatermarkConfig,
} from '../types/pdf';
import { PageThumb } from './pages';
import { toPdfImageUrl } from '../services/images';
import { removeWhiteBackgroundFromSignature } from '../services/securityAndPii';
import { PageDiffReport, compareTwoPdfs } from '../services/aecAndCompare';
import {
  OcrLayoutMode,
  OcrPageResult,
  OcrQualityMode,
  createPdfFromMarkdownText,
  runLocalOcrOnPdfPage,
} from '../services/conversionAndOcr';
import { extractSpeedReaderStream } from '../services/beyondIntelligence';
import { DEFAULT_BATES, DEFAULT_HEADER_FOOTER, DEFAULT_WATERMARK } from '../services/documentDefaults';
import { Overlay } from './dialogs';

export type ActiveModalType =
  | 'none'
  | 'signature'
  | 'compare'
  | 'ocr'
  | 'rsvp'
  | 'organizer'
  | 'command'
  | 'markdown-create'
  | 'watermark-bates';

const MODAL_LABELS: Record<ActiveModalType, string> = {
  none: '',
  signature: 'Firma',
  compare: 'Comparar documentos',
  ocr: 'Reconocer texto',
  rsvp: 'Lectura rápida',
  organizer: 'Organizar páginas',
  command: 'Buscar una acción',
  'markdown-create': 'Crear PDF desde texto',
  'watermark-bates': 'Marca de agua y numeración',
};

interface CommandActionItem {
  id: string;
  label: string;
  category: string;
  run: () => void;
}

interface StudioModalsProps {
  modal: ActiveModalType;
  onClose: () => void;
  tab: DocumentTab | null;
  pdfProxy: pdfjsLib.PDFDocumentProxy | null;
  onSignatureReady: (pngDataUrl: string) => void;
  onInjectOcrResult: (res: OcrPageResult) => void;
  onMovePage: (from: number, to: number) => void;
  onRotatePage: (pageIndex: number) => void;
  onDeletePage: (pageIndex: number) => void;
  onExtractPages: (indices: number[]) => void;
  onCreateNewTabFromBytes: (name: string, bytes: Uint8Array) => void;
  onUpdateWatermarkBates: (wm: WatermarkConfig, hf: HeaderFooterConfig, bt: BatesConfig) => void;
  commands: CommandActionItem[];
}

export const StudioModals: React.FC<StudioModalsProps> = ({
  modal,
  onClose,
  tab,
  pdfProxy,
  onSignatureReady,
  onInjectOcrResult,
  onMovePage,
  onRotatePage,
  onDeletePage,
  onExtractPages,
  onCreateNewTabFromBytes,
  onUpdateWatermarkBates,
  commands,
}) => {
  const [sigMode, setSigMode] = useState<'draw' | 'type' | 'upload'>('draw');
  const [sigInk, setSigInk] = useState('#0f172a');
  const [typedSig, setTypedSig] = useState('Alejandro Mendoza');
  const [uploadedSig, setUploadedSig] = useState<string>('');
  const [sigError, setSigError] = useState('');
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingSig = useRef(false);

  const [diffReports, setDiffReports] = useState<PageDiffReport[]>([]);
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffPageIdx, setDiffPageIdx] = useState(0);
  const [diffView, setDiffView] = useState<'heatmap' | 'side-by-side'>('heatmap');

  const [ocrLang, setOcrLang] = useState<'spa+eng' | 'spa' | 'eng'>('spa+eng');
  const [ocrQuality, setOcrQuality] = useState<OcrQualityMode>('ultra');
  const [ocrLayout, setOcrLayout] = useState<OcrLayoutMode>('table-form');
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState<{ pct: number; status: string } | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrPageResult | null>(null);

  const [wpm, setWpm] = useState(420);
  const [rsvpPlaying, setRsvpPlaying] = useState(false);
  const [rsvpIdx, setRsvpIdx] = useState(0);
  const rsvpTokens = useMemo(() => (tab && modal === 'rsvp' ? extractSpeedReaderStream(tab) : []), [tab, modal]);

  const [selectedOrgPages, setSelectedOrgPages] = useState<number[]>([0]);

  const [wmDraft, setWmDraft] = useState<WatermarkConfig>(tab?.watermark || DEFAULT_WATERMARK);
  const [hfDraft, setHfDraft] = useState<HeaderFooterConfig>(tab?.headerFooter || DEFAULT_HEADER_FOOTER);
  const [btDraft, setBtDraft] = useState<BatesConfig>(tab?.bates || DEFAULT_BATES);

  const [mdTitle, setMdTitle] = useState('Informe_Ejecutivo_2026');
  const [mdBody, setMdBody] = useState(
    '# Propuesta Estratégica 2026\n\n## 1. Resumen del Proyecto\nEste documento ha sido compilado localmente desde Markdown en WICER PDF.\n\n## 2. Objetivos Clave\n- Privacidad 100% local sin subida a servidores externos.\n- Edición nativa, OCR y firma criptográfica integrada.'
  );

  const [cmdQuery, setCmdQuery] = useState('');

  useEffect(() => {
    if (tab) {
      setWmDraft(tab.watermark);
      setHfDraft(tab.headerFooter);
      setBtDraft(tab.bates);
    }
    // Solo al abrir la ventana o cambiar de documento: si no, se perdería lo que se está escribiendo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab?.id, modal]);

  useEffect(() => {
    if (modal !== 'rsvp' || !rsvpPlaying) return;
    if (rsvpIdx >= rsvpTokens.length - 1) {
      setRsvpPlaying(false);
      return;
    }
    const baseMs = Math.round(60000 / Math.max(120, wpm));
    const currentWord = rsvpTokens[rsvpIdx]?.word || '';
    const extraPause = /[.!?;:]$/.test(currentWord) ? baseMs * 0.85 : /[,]$/.test(currentWord) ? baseMs * 0.35 : 0;

    const timer = window.setTimeout(() => {
      setRsvpIdx((i) => Math.min(rsvpTokens.length - 1, i + 1));
    }, baseMs + extraPause);

    return () => window.clearTimeout(timer);
  }, [modal, rsvpPlaying, rsvpIdx, wpm, rsvpTokens]);

  if (modal === 'none') return null;

  const clearSignatureCanvas = () => {
    const c = sigCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx?.clearRect(0, 0, c.width, c.height);
  };

  const confirmSignature = async () => {
    if (sigMode === 'draw' && sigCanvasRef.current) {
      onSignatureReady(sigCanvasRef.current.toDataURL('image/png'));
      onClose();
      return;
    }
    if (sigMode === 'type') {
      const off = document.createElement('canvas');
      off.width = 460;
      off.height = 140;
      const ctx = off.getContext('2d')!;
      ctx.clearRect(0, 0, off.width, off.height);
      ctx.fillStyle = sigInk;
      ctx.font = 'italic 600 52px "Dancing Script", Georgia, serif';
      // Sin esperar a la letra, la firma podría salir con otra.
      await document.fonts.load(ctx.font, typedSig || 'Firma').catch(() => []);
      ctx.fillText(typedSig || 'Firma', 24, 92);
      onSignatureReady(off.toDataURL('image/png'));
      onClose();
      return;
    }
    if (sigMode === 'upload' && uploadedSig) {
      onSignatureReady(uploadedSig);
      onClose();
    }
  };

  const runCompareWithBytes = async (secondBytes: Uint8Array) => {
    if (!tab) return;
    setDiffLoading(true);
    try {
      const reps = await compareTwoPdfs(tab.pdfBytes, secondBytes);
      setDiffReports(reps);
      setDiffPageIdx(0);
    } finally {
      setDiffLoading(false);
    }
  };

  return (
    <Overlay key={modal} label={MODAL_LABELS[modal]} onClose={onClose} dismissOnBackdrop={modal === 'command'}>
      {/* MODAL 1: eSIGN ELECTRONIC SIGNATURE STUDIO */}
      {modal === 'signature' && tab && (
        <div className="w-full max-w-lg rounded-2xl bg-app-panel border border-app-border shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-app-topbar border-b border-app-border">
            <div className="flex items-center gap-2 text-sm font-semibold text-app-text">
              <PenTool className="w-4 h-4 text-app-accent" />
              <span>Firmar</span>
            </div>
            <button type="button" onClick={onClose} className="btn-icon -mr-2" aria-label="Cerrar">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1 bg-app-card p-1 rounded-lg border border-app-border">
                {[
                  { id: 'draw' as const, label: 'Manuscrita' },
                  { id: 'type' as const, label: 'Caligráfica' },
                  { id: 'upload' as const, label: 'Subir imagen' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSigMode(m.id)}
                    className={`px-3 py-1 rounded-md text-xs font-medium ${
                      sigMode === m.id ? 'bg-app-accent text-white' : 'text-app-sec hover:text-app-text'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                {[
                  ['#0f172a', 'Negro'],
                  ['#1d4ed8', 'Azul'],
                  ['#be123c', 'Rojo'],
                ].map(([ink, name]) => (
                  <button
                    key={ink}
                    type="button"
                    onClick={() => setSigInk(ink)}
                    aria-label={`Tinta: ${name}`}
                    aria-pressed={sigInk === ink}
                    className="grid place-items-center w-8 h-8 max-md:w-11 max-md:h-11 rounded-full"
                  >
                    <span
                      style={{ backgroundColor: ink }}
                      className={`w-5 h-5 rounded-full border ${
                        sigInk === ink ? 'ring-2 ring-app-accent border-white' : 'border-app-borderstrong'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            {sigMode === 'draw' && (
              <div className="space-y-2">
                <canvas
                  ref={sigCanvasRef}
                  width={460}
                  height={165}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    isDrawingSig.current = true;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const scaleX = e.currentTarget.width / rect.width;
                    const scaleY = e.currentTarget.height / rect.height;
                    const ctx = e.currentTarget.getContext('2d')!;
                    ctx.strokeStyle = sigInk;
                    ctx.lineWidth = 2.8;
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo((e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
                  }}
                  onPointerMove={(e) => {
                    if (!isDrawingSig.current) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const scaleX = e.currentTarget.width / rect.width;
                    const scaleY = e.currentTarget.height / rect.height;
                    const ctx = e.currentTarget.getContext('2d')!;
                    ctx.lineTo((e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
                    ctx.stroke();
                  }}
                  onPointerUp={() => {
                    isDrawingSig.current = false;
                  }}
                  onPointerCancel={() => {
                    isDrawingSig.current = false;
                  }}
                  className="w-full bg-white rounded-xl border-2 border-dashed border-app-borderstrong cursor-crosshair shadow-inner touch-none"
                />
                <div className="flex justify-between text-xs text-app-muted">
                  <span>Dibuja tu firma</span>
                  <button type="button" onClick={clearSignatureCanvas} className="text-app-danger font-semibold hover:underline">
                    Borrar trazo
                  </button>
                </div>
              </div>
            )}

            {sigMode === 'type' && (
              <div className="space-y-3">
                <input
                  type="text"
                  value={typedSig}
                  onChange={(e) => setTypedSig(e.target.value)}
                  placeholder="Escribe tu nombre y apellidos"
                  className="w-full bg-app-card border border-app-border rounded-lg px-3 py-2 text-sm text-app-text"
                />
                <div
                  style={{ color: sigInk }}
                  className="h-32 rounded-xl bg-white border border-app-border flex items-center justify-center font-signature text-4xl select-none"
                >
                  {typedSig || 'Tu Firma'}
                </div>
              </div>
            )}

            {sigMode === 'upload' && (
              <div className="space-y-3">
                <label className="flex flex-col items-center justify-center h-36 rounded-xl border-2 border-dashed border-app-borderstrong bg-app-card hover:border-app-accent cursor-pointer">
                  <Upload className="w-6 h-6 text-app-accent mb-1.5" />
                  <span className="text-xs text-app-sec px-4 text-center">
                    Sube foto de tu firma en papel (eliminamos el fondo blanco automáticamente)
                  </span>
                  <input
                    type="file"
                    accept="image/*,.webp,.heic,.heif"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setSigError('');
                      try {
                        setUploadedSig(await removeWhiteBackgroundFromSignature(await toPdfImageUrl(file)));
                      } catch (err) {
                        setSigError(err instanceof Error && err.message ? err.message : 'No se pudo leer la imagen.');
                      }
                    }}
                  />
                </label>
                {sigError && (
                  <p role="alert" className="text-sm text-app-danger">
                    {sigError}
                  </p>
                )}
                {uploadedSig && (
                  <div className="p-2 bg-white border border-app-border rounded-lg flex justify-center">
                    <img src={uploadedSig} alt="Firma sin fondo" className="h-20 object-contain" />
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs bg-app-card border border-app-border text-app-sec"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmSignature}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-app-accent hover:bg-app-accenthover text-white"
              >
                Usar firma
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: VISUAL & SEMANTIC DOCUMENT DIFF COMPARISON */}
      {modal === 'compare' && tab && (
        <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl bg-app-panel border border-app-border shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-app-topbar border-b border-app-border">
            <div className="flex items-center gap-2 text-sm font-semibold text-app-text">
              <GitCompare className="w-4 h-4 text-app-accent" />
              <span>Comparar dos versiones</span>
            </div>
            <button type="button" onClick={onClose} className="btn-icon -mr-2" aria-label="Cerrar">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 border-b border-app-border flex flex-wrap items-center justify-between gap-3 bg-app-panel">
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-app-accent hover:bg-app-accenthover text-white text-xs font-semibold cursor-pointer shadow-2xs">
                <Upload className="w-3.5 h-3.5" />
                <span>Elegir el segundo PDF</span>
                <input
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const bytes = new Uint8Array(await file.arrayBuffer());
                    await runCompareWithBytes(bytes);
                  }}
                />
              </label>
            </div>

            {diffReports.length > 0 && (
              <div className="flex items-center gap-2">
                <div className="flex bg-app-card p-1 rounded-lg border border-app-border text-xs">
                  <button
                    type="button"
                    onClick={() => setDiffView('heatmap')}
                    className={`px-2.5 py-1 rounded font-medium ${
                      diffView === 'heatmap' ? 'bg-app-accent text-white' : 'text-app-sec'
                    }`}
                  >
                    Mapa de Calor Superpuesto
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiffView('side-by-side')}
                    className={`px-2.5 py-1 rounded font-medium ${
                      diffView === 'side-by-side' ? 'bg-app-accent text-white' : 'text-app-sec'
                    }`}
                  >
                    Lado a Lado
                  </button>
                </div>

                <select
                  value={diffPageIdx}
                  onChange={(e) => setDiffPageIdx(Number(e.target.value))}
                  className="text-xs bg-app-card border border-app-border rounded-lg px-2.5 py-1.5 text-app-text"
                >
                  {diffReports.map((r, idx) => (
                    <option key={r.pageNumber} value={idx}>
                      Pág. {r.pageNumber} ({r.changedPixelRatioPct}% cambio)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {diffLoading ? (
              <div className="py-16 text-center text-sm text-app-accent font-semibold animate-pulse">
                Escaneando diferencias píxel a píxel y cláusulas textuales entre ambas versiones...
              </div>
            ) : diffReports.length === 0 ? (
              <div className="py-14 text-center text-app-sec text-xs space-y-2">
                <p>
                  Pulsa <strong>"Elegir el segundo PDF"</strong> para comparar el documento actual con otra versión.
                </p>
                <p className="text-app-muted">
                  Detecta modificaciones numéricas, cláusulas contractuales alteradas y cambios geométricos en planos AEC.
                </p>
              </div>
            ) : (
              (() => {
                const rep = diffReports[diffPageIdx];
                if (!rep) return null;
                return (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                    <div className="lg:col-span-2 flex justify-center bg-app-canvas p-4 rounded-xl border border-app-border">
                      {diffView === 'heatmap' ? (
                        <img
                          src={rep.diffHeatmapUrl}
                          alt="Diff Heatmap"
                          className="max-h-[58vh] object-contain rounded shadow-md"
                        />
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <div className="text-xs font-semibold text-app-sec mb-1 text-center">Versión actual</div>
                            <img src={rep.imgDataUrlA} alt="Version A" className="max-h-[54vh] object-contain rounded shadow-xs" />
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-app-accent mb-1 text-center">Segunda versión</div>
                            <img src={rep.imgDataUrlB} alt="Version B" className="max-h-[54vh] object-contain rounded shadow-xs" />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-3 text-xs">
                      <div className="p-3 rounded-xl bg-app-card border border-app-border">
                        <div className="text-app-muted">Variación Visual en Página {rep.pageNumber}</div>
                        <div className="text-xl font-semibold text-app-text mt-0.5">{rep.changedPixelRatioPct}%</div>
                        <div className="text-xs text-app-sec mt-1">
                          <span className="text-app-accent font-semibold">Verde</span> = Añadido en Versión B ·{' '}
                          <span className="text-app-danger font-semibold">Rojo</span> = Eliminado de Versión A
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-app-accentsoft border border-app-accent/30 space-y-1.5">
                        <div className="font-semibold text-app-accent">
                          Líneas / Cifras Nuevas en B ({rep.addedLines.length})
                        </div>
                        {rep.addedLines.length === 0 ? (
                          <div className="text-app-muted text-xs">Sin texto añadido en esta página.</div>
                        ) : (
                          rep.addedLines.map((ln, i) => (
                            <div key={i} className="text-xs text-app-text bg-app-panel border border-app-accent/20 p-1.5 rounded">
                              + {ln}
                            </div>
                          ))
                        )}
                      </div>

                      <div className="p-3 rounded-xl bg-app-dangersoft border border-app-danger/30 space-y-1.5">
                        <div className="font-semibold text-app-danger">
                          Líneas / Cifras Originales en A ({rep.removedLines.length})
                        </div>
                        {rep.removedLines.length === 0 ? (
                          <div className="text-app-muted text-xs">Sin texto eliminado en esta página.</div>
                        ) : (
                          rep.removedLines.map((ln, i) => (
                            <div key={i} className="text-xs text-app-text bg-app-panel border border-app-danger/20 p-1.5 rounded">
                              - {ln}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* MODAL 3: MULTI-TIER OCR ENGINE */}
      {modal === 'ocr' && tab && (
        <div className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl bg-app-panel border border-app-border shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-app-topbar border-b border-app-border shrink-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-app-text">
              <ScanText className="w-4 h-4 text-app-accent" />
              <span>Reconocer texto (página {tab.currentPage + 1})</span>
            </div>
            <button type="button" onClick={onClose} className="btn-icon -mr-2" aria-label="Cerrar">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto">
            {/* Nivel de precisión del OCR */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-app-muted">
                  Precisión
                </span>
                <span className="text-xs font-semibold text-app-accent">
                  En tu dispositivo
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  {
                    id: 'fast' as const,
                    title: 'Rápido',
                    desc: 'Para textos nítidos y sencillos.',
                  },
                  {
                    id: 'balanced' as const,
                    title: 'Equilibrado',
                    desc: 'Para contratos y facturas.',
                  },
                  {
                    id: 'ultra' as const,
                    title: 'Máxima precisión',
                    desc: 'Para letra pequeña y tablas densas. Tarda más.',
                  },
                ].map((tier) => (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => setOcrQuality(tier.id)}
                    className={`text-left p-2.5 rounded-xl border transition-all ${
                      ocrQuality === tier.id
                        ? 'bg-app-accentsoft border-app-accent shadow-2xs'
                        : 'bg-app-card border-app-border hover:border-app-borderstrong'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-app-text">{tier.title}</span>
                    </div>
                    <p className="text-xs text-app-sec mt-1 leading-snug">{tier.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={ocrLang}
                  onChange={(e) => setOcrLang(e.target.value as 'spa+eng' | 'spa' | 'eng')}
                  className="bg-app-card border border-app-border rounded-lg px-2.5 py-2 text-app-text"
                >
                  <option value="spa+eng">Español + Inglés</option>
                  <option value="spa">Solo Español</option>
                  <option value="eng">Solo Inglés</option>
                </select>

                <select
                  value={ocrLayout}
                  onChange={(e) => setOcrLayout(e.target.value as OcrLayoutMode)}
                  className="bg-app-card border border-app-border rounded-lg px-2.5 py-2 text-app-text"
                  title="Modo de segmentación de página"
                >
                  <option value="table-form">Tablas y formularios</option>
                  <option value="auto">Párrafos</option>
                </select>
              </div>

              <button
                type="button"
                onClick={async () => {
                  setOcrResult(null);
                  setOcrError(null);
                  try {
                    const res = await runLocalOcrOnPdfPage(
                      tab.pdfBytes,
                      tab.currentPage,
                      {
                        lang: ocrLang,
                        quality: ocrQuality,
                        layoutMode: ocrLayout,
                      },
                      (pct, status) => setOcrProgress({ pct, status })
                    );
                    setOcrResult(res);
                  } catch (ex) {
                    setOcrError(ex instanceof Error ? ex.message : String(ex));
                  } finally {
                    setOcrProgress(null);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-app-accent hover:bg-app-accenthover text-white font-semibold shadow-2xs"
              >
                Reconocer texto
              </button>
            </div>

            {ocrError && (
              <div className="p-3 rounded-xl bg-app-dangersoft border border-app-danger/35 text-app-danger font-medium">
                {ocrError}
              </div>
            )}

            {ocrProgress && (
              <div className="space-y-1.5 p-3 rounded-xl bg-app-card border border-app-border">
                <div className="flex justify-between text-app-sec">
                  <span>{ocrProgress.status}</span>
                  <span className="font-mono font-semibold">{ocrProgress.pct}%</span>
                </div>
                <div className="w-full h-2 bg-app-panel border border-app-border rounded-full overflow-hidden">
                  <div style={{ width: `${ocrProgress.pct}%` }} className="h-full bg-app-accent transition-all" />
                </div>
              </div>
            )}

            {ocrResult && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-app-accent font-semibold">
                  <span>
                    {ocrResult.engineLabel} · Precisión {ocrResult.confidence}% ({ocrResult.lines.length} bloques/celdas)
                  </span>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard.writeText(ocrResult.text)}
                    className="flex items-center gap-1 text-app-sec hover:text-app-text"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copiar texto
                  </button>
                </div>
                <textarea
                  rows={7}
                  value={ocrResult.text}
                  onChange={(e) => setOcrResult({ ...ocrResult, text: e.target.value })}
                  className="w-full bg-app-card border border-app-border rounded-xl p-3 text-app-text font-mono"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onInjectOcrResult(ocrResult);
                      onClose();
                    }}
                    className="px-4 py-2 rounded-lg bg-app-accent hover:bg-app-accenthover text-white font-semibold"
                  >
                    Activar Capa Editable (Sin Alterar Diseño)
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 4: RSVP 500+ WPM SPEED READER */}
      {modal === 'rsvp' && tab && (
        <div className="w-full max-w-xl rounded-2xl bg-app-panel border border-app-border shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-app-topbar border-b border-app-border">
            <div className="flex items-center gap-2 text-sm font-semibold text-app-text">
              <Zap className="w-4 h-4 text-app-warn" />
              <span>Lector Rápido Cognitivo RSVP ({wpm} PPM)</span>
            </div>
            <button type="button" onClick={onClose} className="btn-icon -mr-2" aria-label="Cerrar">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-6 space-y-5">
            <div className="h-32 rounded-2xl bg-app-card border border-app-border flex flex-col items-center justify-center relative">
              {(() => {
                const token = rsvpTokens[rsvpIdx]?.word || 'Listo';
                const orpIdx = Math.min(token.length - 1, Math.floor(token.length * 0.35));
                return (
                  <div className="text-3xl sm:text-4xl font-mono tracking-wide select-none text-app-text">
                    <span>{token.slice(0, orpIdx)}</span>
                    <span className="text-app-danger font-semibold underline">{token[orpIdx] || ''}</span>
                    <span>{token.slice(orpIdx + 1)}</span>
                  </div>
                );
              })()}
              <span className="absolute bottom-2 right-3 text-xs font-mono text-app-muted">
                Palabra {rsvpIdx + 1} / {Math.max(1, rsvpTokens.length)} · Pág.{' '}
                {(rsvpTokens[rsvpIdx]?.pageIndex ?? 0) + 1}
              </span>
            </div>

            <input
              type="range"
              min={0}
              max={Math.max(0, rsvpTokens.length - 1)}
              value={rsvpIdx}
              onChange={(e) => setRsvpIdx(Number(e.target.value))}
              className="w-full accent-app-accent"
            />

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRsvpPlaying((p) => !p)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-app-accent hover:bg-app-accenthover text-white text-xs font-semibold"
                >
                  {rsvpPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{rsvpPlaying ? 'Pausar' : 'Iniciar Lectura'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRsvpPlaying(false);
                    setRsvpIdx(0);
                  }}
                  className="p-2 rounded-lg bg-app-card border border-app-border hover:bg-app-hover text-app-sec"
                  title="Reiniciar"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs text-app-sec">
                <span>Velocidad:</span>
                <input
                  type="range"
                  min={180}
                  max={750}
                  step={30}
                  value={wpm}
                  onChange={(e) => setWpm(Number(e.target.value))}
                  className="w-28 accent-app-warn"
                />
                <span className="font-mono font-semibold text-app-warn">{wpm} PPM</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: VISUAL PAGE ORGANIZER & SPLIT */}
      {modal === 'organizer' && tab && (
        <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-app-panel border border-app-border shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-app-topbar border-b border-app-border">
            <div className="flex items-center gap-2 text-sm font-semibold text-app-text">
              <Layers className="w-4 h-4 text-app-accent" />
              <span>Organizar páginas</span>
            </div>
            <button type="button" onClick={onClose} className="btn-icon -mr-2" aria-label="Cerrar">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-5 py-3 border-b border-app-border flex items-center justify-between text-xs">
            <span className="text-app-sec font-medium">
              {selectedOrgPages.length} página(s) seleccionada(s) de {tab.pageCount}
            </span>
            <button
              type="button"
              disabled={selectedOrgPages.length === 0}
              onClick={() => {
                onExtractPages([...selectedOrgPages].sort((a, b) => a - b));
                onClose();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-app-accent hover:bg-app-accenthover text-white font-semibold disabled:opacity-40"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Extraer la selección</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 bg-app-canvas">
            {Array.from({ length: tab.pageCount }).map((_, idx) => {
              const isSel = selectedOrgPages.includes(idx);
              return (
                <div
                  key={idx}
                  onClick={() =>
                    setSelectedOrgPages((prev) =>
                      prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
                    )
                  }
                  className={`p-3 rounded-xl border cursor-pointer transition-all ${
                    isSel ? 'bg-app-accentsoft border-app-accent shadow-xs' : 'bg-app-panel border-app-border'
                  }`}
                >
                  <div className="aspect-[1/1.414] bg-white rounded overflow-hidden mb-2 shadow-xs border border-black/5">
                    <PageThumb pdfProxy={pdfProxy} pageIndex={idx} scale={0.32} />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-app-text">Pág. {idx + 1}</span>
                    <div className="flex items-center gap-1 text-app-sec" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMovePage(idx, idx - 1)}
                        className="p-1 hover:bg-app-hover rounded disabled:opacity-25"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === tab.pageCount - 1}
                        onClick={() => onMovePage(idx, idx + 1)}
                        className="p-1 hover:bg-app-hover rounded disabled:opacity-25"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => onRotatePage(idx)} className="p-1 hover:bg-app-hover rounded">
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                      {tab.pageCount > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeletePage(idx)}
                          className="p-1 hover:bg-app-dangersoft text-app-danger rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MODAL 6: WATERMARK, HEADER/FOOTER & LEGAL BATES NUMBERING */}
      {modal === 'watermark-bates' && tab && (
        <div className="w-full max-w-xl rounded-2xl bg-app-panel border border-app-border shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-app-topbar border-b border-app-border">
            <div className="flex items-center gap-2 text-sm font-semibold text-app-text">
              <Hash className="w-4 h-4 text-app-accent" />
              <span>Marca de agua y numeración</span>
            </div>
            <button type="button" onClick={onClose} className="btn-icon -mr-2" aria-label="Cerrar">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4 text-xs max-h-[80vh] overflow-y-auto">
            <div className="p-3.5 rounded-xl bg-app-card border border-app-border space-y-2.5">
              <label className="flex items-center justify-between font-semibold text-app-text">
                <span>Marca de agua</span>
                <input
                  type="checkbox"
                  checked={wmDraft.enabled}
                  onChange={(e) => setWmDraft({ ...wmDraft, enabled: e.target.checked })}
                  className="accent-app-accent"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={wmDraft.text}
                  onChange={(e) => setWmDraft({ ...wmDraft, text: e.target.value })}
                  placeholder="Texto marca de agua"
                  className="bg-app-panel border border-app-border rounded-lg px-2.5 py-1.5 text-app-text"
                />
                <label className="flex items-center gap-2 text-app-sec">
                  <span>Mosaico repetido</span>
                  <input
                    type="checkbox"
                    checked={wmDraft.tiled}
                    onChange={(e) => setWmDraft({ ...wmDraft, tiled: e.target.checked })}
                  />
                </label>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-app-card border border-app-border space-y-2.5">
              <label className="flex items-center justify-between font-semibold text-app-text">
                <span>Encabezados y Pies Dinámicos (usa {'{page}'}, {'{total}'}, {'{date}'})</span>
                <input
                  type="checkbox"
                  checked={hfDraft.enabled}
                  onChange={(e) => setHfDraft({ ...hfDraft, enabled: e.target.checked })}
                  className="accent-app-accent"
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={hfDraft.headerLeft}
                  onChange={(e) => setHfDraft({ ...hfDraft, headerLeft: e.target.value })}
                  placeholder="Encabezado Izq."
                  className="bg-app-panel border border-app-border rounded px-2 py-1 text-app-text"
                />
                <input
                  type="text"
                  value={hfDraft.headerCenter}
                  onChange={(e) => setHfDraft({ ...hfDraft, headerCenter: e.target.value })}
                  placeholder="Encabezado Centro"
                  className="bg-app-panel border border-app-border rounded px-2 py-1 text-app-text"
                />
                <input
                  type="text"
                  value={hfDraft.headerRight}
                  onChange={(e) => setHfDraft({ ...hfDraft, headerRight: e.target.value })}
                  placeholder="Encabezado Der."
                  className="bg-app-panel border border-app-border rounded px-2 py-1 text-app-text"
                />
                <input
                  type="text"
                  value={hfDraft.footerLeft}
                  onChange={(e) => setHfDraft({ ...hfDraft, footerLeft: e.target.value })}
                  placeholder="Pie Izq."
                  className="bg-app-panel border border-app-border rounded px-2 py-1 text-app-text"
                />
                <input
                  type="text"
                  value={hfDraft.footerCenter}
                  onChange={(e) => setHfDraft({ ...hfDraft, footerCenter: e.target.value })}
                  placeholder="Pie Centro"
                  className="bg-app-panel border border-app-border rounded px-2 py-1 text-app-text"
                />
                <input
                  type="text"
                  value={hfDraft.footerRight}
                  onChange={(e) => setHfDraft({ ...hfDraft, footerRight: e.target.value })}
                  placeholder="Pág {page} de {total}"
                  className="bg-app-panel border border-app-border rounded px-2 py-1 text-app-text"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-app-card border border-app-border space-y-2.5">
              <label className="flex items-center justify-between font-semibold text-app-text">
                <span>Numeración de páginas</span>
                <input
                  type="checkbox"
                  checked={btDraft.enabled}
                  onChange={(e) => setBtDraft({ ...btDraft, enabled: e.target.checked })}
                  className="accent-app-accent"
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={btDraft.prefix}
                  onChange={(e) => setBtDraft({ ...btDraft, prefix: e.target.value })}
                  placeholder="Prefijo (ej. EXP-)"
                  className="bg-app-panel border border-app-border rounded px-2 py-1 text-app-text font-mono"
                />
                <input
                  type="number"
                  value={btDraft.startNumber}
                  onChange={(e) => setBtDraft({ ...btDraft, startNumber: Number(e.target.value) })}
                  placeholder="Inicio"
                  className="bg-app-panel border border-app-border rounded px-2 py-1 text-app-text font-mono"
                />
                <select
                  value={btDraft.position}
                  onChange={(e) => setBtDraft({ ...btDraft, position: e.target.value as BatesConfig['position'] })}
                  className="bg-app-panel border border-app-border rounded px-2 py-1 text-app-text"
                >
                  <option value="top-right">Arriba Derecha</option>
                  <option value="top-left">Arriba Izquierda</option>
                  <option value="bottom-right">Abajo Derecha</option>
                  <option value="bottom-left">Abajo Izquierda</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-app-card border border-app-border text-app-sec"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateWatermarkBates(wmDraft, hfDraft, btDraft);
                  onClose();
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-app-accent hover:bg-app-accenthover text-white font-semibold"
              >
                <Check className="w-3.5 h-3.5" /> Aplicar al Documento
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 7: CREATE PDF FROM MARKDOWN (WORKS EVEN FROM HOME PAGE!) */}
      {modal === 'markdown-create' && (
        <div className="w-full max-w-xl rounded-2xl bg-app-panel border border-app-border shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-app-topbar border-b border-app-border">
            <div className="flex items-center gap-2 text-sm font-semibold text-app-text">
              <FilePlus2 className="w-4 h-4 text-app-accent" />
              <span>Crear un PDF desde texto</span>
            </div>
            <button type="button" onClick={onClose} className="btn-icon -mr-2" aria-label="Cerrar">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-5 space-y-3 text-xs">
            <input
              type="text"
              value={mdTitle}
              onChange={(e) => setMdTitle(e.target.value)}
              placeholder="Nombre del documento"
              className="w-full bg-app-card border border-app-border rounded-lg px-3 py-2 text-app-text"
            />
            <textarea
              rows={10}
              value={mdBody}
              onChange={(e) => setMdBody(e.target.value)}
              className="w-full bg-app-card border border-app-border rounded-xl p-3 text-app-text font-mono"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-app-card border border-app-border text-app-sec"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const bytes = await createPdfFromMarkdownText(mdTitle, mdBody);
                  onCreateNewTabFromBytes(`${mdTitle}.pdf`, bytes);
                  onClose();
                }}
                className="px-4 py-2 rounded-lg bg-app-accent hover:bg-app-accenthover text-white font-semibold"
              >
                Generar PDF y Abrir Pestaña
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 8: COMMAND PALETTE (CTRL+K) */}
      {modal === 'command' && (
        <div className="w-full max-w-lg rounded-2xl bg-app-panel border border-app-border shadow-2xl overflow-hidden">
          <div className="flex items-center gap-2.5 px-4 py-3 bg-app-topbar border-b border-app-border">
            <Search className="w-4 h-4 text-app-accent" />
            <input
              type="text"
              autoFocus
              value={cmdQuery}
              onChange={(e) => setCmdQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') onClose();
              }}
              placeholder="Escribe cualquier herramienta o acción (p. ej. firmar, Word, tema)"
              className="flex-1 bg-transparent text-sm text-app-text placeholder:text-app-muted focus:outline-none"
            />
            <button type="button" onClick={onClose} className="btn-icon -mr-2" aria-label="Cerrar">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto p-2 space-y-1">
            {commands
              .filter(
                (c) =>
                  !cmdQuery.trim() ||
                  c.label.toLowerCase().includes(cmdQuery.toLowerCase()) ||
                  c.category.toLowerCase().includes(cmdQuery.toLowerCase())
              )
              .map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    cmd.run();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-app-text hover:bg-app-accenthover hover:text-white transition-colors"
                >
                  <span className="font-medium">{cmd.label}</span>
                  <span className="text-xs opacity-75">{cmd.category}</span>
                </button>
              ))}
          </div>
        </div>
      )}
    </Overlay>
  );
};
