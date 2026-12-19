import React, { useEffect, useRef, useState } from 'react';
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
  Sparkles,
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
import { removeWhiteBackgroundFromSignature } from '../services/securityAndPii';
import { PageDiffReport, compareTwoPdfs } from '../services/aecAndCompare';
import { generateDemoCorporatePdf } from '../services/demoPdfGenerator';
import {
  OcrPageResult,
  createPdfFromMarkdownText,
  runLocalOcrOnPdfPage,
} from '../services/conversionAndOcr';
import { extractSpeedReaderStream } from '../services/beyondIntelligence';
import { renderPdfPageToDataUrl } from '../services/pdfEngine';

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

interface CommandActionItem {
  id: string;
  label: string;
  category: string;
  run: () => void;
}

interface StudioModalsProps {
  modal: ActiveModalType;
  onClose: () => void;
  tab: DocumentTab;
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
  // 1. Signature Studio state
  const [sigMode, setSigMode] = useState<'draw' | 'type' | 'upload'>('draw');
  const [sigInk, setSigInk] = useState('#0f172a');
  const [typedSig, setTypedSig] = useState('Alejandro Mendoza');
  const [uploadedSig, setUploadedSig] = useState<string>('');
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingSig = useRef(false);

  // 2. Compare Diff state
  const [diffReports, setDiffReports] = useState<PageDiffReport[]>([]);
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffPageIdx, setDiffPageIdx] = useState(0);
  const [diffView, setDiffView] = useState<'heatmap' | 'side-by-side'>('heatmap');

  // 3. OCR state
  const [ocrLang, setOcrLang] = useState<'spa+eng' | 'spa' | 'eng'>('spa+eng');
  const [ocrProgress, setOcrProgress] = useState<{ pct: number; status: string } | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrPageResult | null>(null);

  // 4. RSVP Speed Reader state
  const [wpm, setWpm] = useState(420);
  const [rsvpPlaying, setRsvpPlaying] = useState(false);
  const [rsvpIdx, setRsvpIdx] = useState(0);
  const rsvpTokens = extractSpeedReaderStream(tab);

  // 5. Organizer state
  const [orgThumbs, setOrgThumbs] = useState<string[]>([]);
  const [selectedOrgPages, setSelectedOrgPages] = useState<number[]>([0]);

  // 6. Watermark / Header-Footer / Bates draft
  const [wmDraft, setWmDraft] = useState<WatermarkConfig>(tab.watermark);
  const [hfDraft, setHfDraft] = useState<HeaderFooterConfig>(tab.headerFooter);
  const [btDraft, setBtDraft] = useState<BatesConfig>(tab.bates);

  // 7. Markdown to PDF draft
  const [mdTitle, setMdTitle] = useState('Informe_Ejecutivo_2026');
  const [mdBody, setMdBody] = useState(
    '# Propuesta Estratégica 2026\n\n## 1. Resumen del Proyecto\nEste documento ha sido compilado localmente desde Markdown en WICER PDF.\n\n## 2. Objetivos Clave\n- Privacidad 100% local sin subida a servidores externos.\n- Edición nativa, OCR y firma criptográfica integrada.'
  );

  // 8. Command Palette query
  const [cmdQuery, setCmdQuery] = useState('');

  useEffect(() => {
    setWmDraft(tab.watermark);
    setHfDraft(tab.headerFooter);
    setBtDraft(tab.bates);
  }, [tab.watermark, tab.headerFooter, tab.bates, modal]);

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

  useEffect(() => {
    let cancelled = false;
    if (modal !== 'organizer' || !pdfProxy) return;
    (async () => {
      const list: string[] = [];
      for (let i = 0; i < pdfProxy.numPages; i++) {
        const u = await renderPdfPageToDataUrl(pdfProxy, i, 0.32, 'image/jpeg');
        if (cancelled) return;
        list.push(u);
      }
      if (!cancelled) setOrgThumbs(list);
    })();
    return () => {
      cancelled = true;
    };
  }, [modal, pdfProxy, tab.pdfBytes]);

  if (modal === 'none') return null;

  const clearSignatureCanvas = () => {
    const c = sigCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx?.clearRect(0, 0, c.width, c.height);
  };

  const confirmSignature = () => {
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
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      {/* MODAL 1: eSIGN ELECTRONIC SIGNATURE STUDIO */}
      {modal === 'signature' && (
        <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-slate-950 border-b border-slate-800">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <PenTool className="w-4 h-4 text-indigo-400" />
              <span>Estudio de Firma Electrónica (eSign)</span>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
                {[
                  { id: 'draw' as const, label: 'Manuscrita' },
                  { id: 'type' as const, label: 'Caligráfica' },
                  { id: 'upload' as const, label: 'Subir Imagen (Sin Fondo)' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSigMode(m.id)}
                    className={`px-3 py-1 rounded-md text-xs font-medium ${
                      sigMode === m.id ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                {['#0f172a', '#1d4ed8', '#be123c'].map((ink) => (
                  <button
                    key={ink}
                    type="button"
                    onClick={() => setSigInk(ink)}
                    style={{ backgroundColor: ink }}
                    className={`w-5 h-5 rounded-full border ${
                      sigInk === ink ? 'ring-2 ring-white border-white' : 'border-slate-600'
                    }`}
                  />
                ))}
              </div>
            </div>

            {sigMode === 'draw' && (
              <div className="space-y-2">
                <canvas
                  ref={sigCanvasRef}
                  width={460}
                  height={165}
                  onMouseDown={(e) => {
                    isDrawingSig.current = true;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ctx = e.currentTarget.getContext('2d')!;
                    ctx.strokeStyle = sigInk;
                    ctx.lineWidth = 2.8;
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
                  }}
                  onMouseMove={(e) => {
                    if (!isDrawingSig.current) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ctx = e.currentTarget.getContext('2d')!;
                    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
                    ctx.stroke();
                  }}
                  onMouseUp={() => {
                    isDrawingSig.current = false;
                  }}
                  className="w-full bg-white rounded-xl border-2 border-dashed border-slate-400 cursor-crosshair"
                />
                <div className="flex justify-between text-xs text-slate-400">
                  <span>Dibuja tu firma con el ratón o trackpad</span>
                  <button type="button" onClick={clearSignatureCanvas} className="text-rose-400 hover:underline">
                    Limpiar lienzo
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
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                />
                <div
                  style={{ color: sigInk }}
                  className="h-32 rounded-xl bg-white flex items-center justify-center font-signature text-4xl select-none"
                >
                  {typedSig || 'Tu Firma'}
                </div>
              </div>
            )}

            {sigMode === 'upload' && (
              <div className="space-y-3">
                <label className="flex flex-col items-center justify-center h-36 rounded-xl border-2 border-dashed border-slate-700 bg-slate-950 hover:border-indigo-500 cursor-pointer">
                  <Upload className="w-6 h-6 text-indigo-400 mb-1.5" />
                  <span className="text-xs text-slate-300">
                    Sube foto de tu firma en papel (eliminamos el fondo blanco automáticamente)
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = async () => {
                        const cleanPng = await removeWhiteBackgroundFromSignature(String(reader.result));
                        setUploadedSig(cleanPng);
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                {uploadedSig && (
                  <div className="p-2 bg-white rounded-lg flex justify-center">
                    <img src={uploadedSig} alt="Firma sin fondo" className="h-20 object-contain" />
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs bg-slate-800 text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmSignature}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white"
              >
                Usar Firma (Clic sobre el PDF para colocar)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: VISUAL & SEMANTIC DOCUMENT DIFF COMPARISON */}
      {modal === 'compare' && (
        <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-slate-950 border-b border-slate-800">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <GitCompare className="w-4 h-4 text-cyan-400" />
              <span>Estudio de Comparación Visual y Semántica de Versiones PDF</span>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-900">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const v2 = await generateDemoCorporatePdf('v2');
                  await runCompareWithBytes(v2);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Comparar contra Demo Versión 2.0 (1 Clic)</span>
              </button>

              <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer border border-slate-700">
                <Upload className="w-3.5 h-3.5 text-indigo-400" />
                <span>Subir Segundo PDF (Versión B)</span>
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
                <div className="flex bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs">
                  <button
                    type="button"
                    onClick={() => setDiffView('heatmap')}
                    className={`px-2.5 py-1 rounded ${
                      diffView === 'heatmap' ? 'bg-indigo-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    Mapa de Calor Superpuesto
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiffView('side-by-side')}
                    className={`px-2.5 py-1 rounded ${
                      diffView === 'side-by-side' ? 'bg-indigo-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    Lado a Lado
                  </button>
                </div>

                <select
                  value={diffPageIdx}
                  onChange={(e) => setDiffPageIdx(Number(e.target.value))}
                  className="text-xs bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-white"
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
              <div className="py-16 text-center text-sm text-cyan-300 animate-pulse">
                Escaneando diferencias píxel a píxel y cláusulas textuales entre ambas versiones...
              </div>
            ) : diffReports.length === 0 ? (
              <div className="py-14 text-center text-slate-400 text-xs space-y-2">
                <p>
                  Selecciona un segundo archivo PDF o pulsa <strong>"Comparar contra Demo Versión 2.0"</strong> para ver el motor Diff en acción.
                </p>
                <p>
                  Detecta modificaciones numéricas, cláusulas contractuales alteradas y cambios geométricos en planos AEC.
                </p>
              </div>
            ) : (
              (() => {
                const rep = diffReports[diffPageIdx];
                if (!rep) return null;
                return (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                    <div className="lg:col-span-2 flex justify-center bg-slate-950 p-4 rounded-xl border border-slate-800">
                      {diffView === 'heatmap' ? (
                        <img
                          src={rep.diffHeatmapUrl}
                          alt="Diff Heatmap"
                          className="max-h-[58vh] object-contain rounded shadow-lg"
                        />
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <div className="text-[11px] text-slate-400 mb-1 text-center">Versión A (Actual)</div>
                            <img src={rep.imgDataUrlA} alt="Version A" className="max-h-[54vh] object-contain rounded" />
                          </div>
                          <div>
                            <div className="text-[11px] text-emerald-400 mb-1 text-center">Versión B (Comparada)</div>
                            <img src={rep.imgDataUrlB} alt="Version B" className="max-h-[54vh] object-contain rounded" />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-3 text-xs">
                      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                        <div className="text-slate-400">Variación Visual en Página {rep.pageNumber}</div>
                        <div className="text-xl font-bold text-white mt-0.5">{rep.changedPixelRatioPct}%</div>
                        <div className="text-[11px] text-slate-400 mt-1">
                          <span className="text-emerald-400 font-semibold">Verde</span> = Añadido en Versión B ·{' '}
                          <span className="text-rose-400 font-semibold">Rojo</span> = Eliminado de Versión A
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/30 space-y-1.5">
                        <div className="font-bold text-emerald-300">
                          Líneas / Cifras Nuevas en B ({rep.addedLines.length})
                        </div>
                        {rep.addedLines.length === 0 ? (
                          <div className="text-slate-400 text-[11px]">Sin adiciones textuales en esta página.</div>
                        ) : (
                          rep.addedLines.map((ln, i) => (
                            <div key={i} className="text-[11px] text-emerald-200 bg-emerald-950/60 p-1.5 rounded">
                              + {ln}
                            </div>
                          ))
                        )}
                      </div>

                      <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/30 space-y-1.5">
                        <div className="font-bold text-rose-300">
                          Líneas / Cifras Originales en A ({rep.removedLines.length})
                        </div>
                        {rep.removedLines.length === 0 ? (
                          <div className="text-slate-400 text-[11px]">Sin eliminaciones textuales en esta página.</div>
                        ) : (
                          rep.removedLines.map((ln, i) => (
                            <div key={i} className="text-[11px] text-rose-200 bg-rose-950/60 p-1.5 rounded">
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

      {/* MODAL 3: LOCAL WEBASSEMBLY OCR (TESSERACT.JS) */}
      {modal === 'ocr' && (
        <div className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-slate-950 border-b border-slate-800">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <ScanText className="w-4 h-4 text-indigo-400" />
              <span>Reconocimiento Óptico OCR Local (Página {tab.currentPage + 1})</span>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between gap-3">
              <select
                value={ocrLang}
                onChange={(e) => setOcrLang(e.target.value as 'spa+eng' | 'spa' | 'eng')}
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
              >
                <option value="spa+eng">Idioma: Español + Inglés (Bilingüe)</option>
                <option value="spa">Idioma: Español</option>
                <option value="eng">Idioma: Inglés</option>
              </select>

              <button
                type="button"
                onClick={async () => {
                  setOcrResult(null);
                  const res = await runLocalOcrOnPdfPage(tab.pdfBytes, tab.currentPage, ocrLang, (pct, status) =>
                    setOcrProgress({ pct, status })
                  );
                  setOcrResult(res);
                  setOcrProgress(null);
                }}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold"
              >
                Iniciar Escaneo OCR Local
              </button>
            </div>

            {ocrProgress && (
              <div className="space-y-1.5 p-3 rounded-xl bg-slate-950 border border-slate-800">
                <div className="flex justify-between text-slate-300">
                  <span>{ocrProgress.status}</span>
                  <span className="font-mono">{ocrProgress.pct}%</span>
                </div>
                <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div style={{ width: `${ocrProgress.pct}%` }} className="h-full bg-indigo-500 transition-all" />
                </div>
              </div>
            )}

            {ocrResult && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-emerald-400 font-semibold">
                  <span>
                    Precisión media OCR: {ocrResult.confidence}% ({ocrResult.lines.length} líneas detectadas)
                  </span>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard.writeText(ocrResult.text)}
                    className="flex items-center gap-1 text-slate-300 hover:text-white"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copiar texto
                  </button>
                </div>
                <textarea
                  rows={9}
                  value={ocrResult.text}
                  onChange={(e) => setOcrResult({ ...ocrResult, text: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-slate-200 font-mono"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onInjectOcrResult(ocrResult);
                      onClose();
                    }}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                  >
                    Inyectar Capa de Texto Editable en la Página
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 4: RSVP 500+ WPM SPEED READER */}
      {modal === 'rsvp' && (
        <div className="w-full max-w-xl rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-slate-950 border-b border-slate-800">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Zap className="w-4 h-4 text-amber-400" />
              <span>Lector Rápido Cognitivo RSVP ({wpm} PPM)</span>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-6 space-y-5">
            <div className="h-32 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col items-center justify-center relative">
              {(() => {
                const token = rsvpTokens[rsvpIdx]?.word || 'Listo';
                const orpIdx = Math.min(token.length - 1, Math.floor(token.length * 0.35));
                return (
                  <div className="text-3xl sm:text-4xl font-mono tracking-wide select-none">
                    <span className="text-slate-200">{token.slice(0, orpIdx)}</span>
                    <span className="text-rose-500 font-extrabold underline">{token[orpIdx] || ''}</span>
                    <span className="text-slate-200">{token.slice(orpIdx + 1)}</span>
                  </div>
                );
              })()}
              <span className="absolute bottom-2 right-3 text-[11px] font-mono text-slate-500">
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
              className="w-full accent-indigo-500"
            />

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRsvpPlaying((p) => !p)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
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
                  className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                  title="Reiniciar"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-300">
                <span>Velocidad:</span>
                <input
                  type="range"
                  min={180}
                  max={750}
                  step={30}
                  value={wpm}
                  onChange={(e) => setWpm(Number(e.target.value))}
                  className="w-28 accent-amber-400"
                />
                <span className="font-mono font-bold text-amber-400">{wpm} PPM</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: VISUAL PAGE ORGANIZER & SPLIT */}
      {modal === 'organizer' && (
        <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-slate-950 border-b border-slate-800">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Layers className="w-4 h-4 text-indigo-400" />
              <span>Organizador Visual de Páginas, Reordenación & Split</span>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-300">
              {selectedOrgPages.length} página(s) seleccionada(s) de {tab.pageCount}
            </span>
            <button
              type="button"
              disabled={selectedOrgPages.length === 0}
              onClick={() => {
                onExtractPages([...selectedOrgPages].sort((a, b) => a - b));
                onClose();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold disabled:opacity-40"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Extraer / Dividir Selección en Nueva Pestaña</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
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
                    isSel ? 'bg-indigo-600/20 border-indigo-500' : 'bg-slate-950 border-slate-800'
                  }`}
                >
                  <div className="aspect-[1/1.414] bg-white rounded overflow-hidden mb-2 shadow">
                    {orgThumbs[idx] && <img src={orgThumbs[idx]} alt={`P.${idx + 1}`} className="w-full h-full object-contain" />}
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">Pág. {idx + 1}</span>
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMovePage(idx, idx - 1)}
                        className="p-1 hover:bg-slate-800 rounded disabled:opacity-25"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === tab.pageCount - 1}
                        onClick={() => onMovePage(idx, idx + 1)}
                        className="p-1 hover:bg-slate-800 rounded disabled:opacity-25"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => onRotatePage(idx)} className="p-1 hover:bg-slate-800 rounded">
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                      {tab.pageCount > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeletePage(idx)}
                          className="p-1 hover:bg-rose-500/20 text-rose-400 rounded"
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
      {modal === 'watermark-bates' && (
        <div className="w-full max-w-xl rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-slate-950 border-b border-slate-800">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Hash className="w-4 h-4 text-indigo-400" />
              <span>Marca de Agua, Encabezado/Pie y Foliado Legal Bates</span>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4 text-xs max-h-[80vh] overflow-y-auto">
            {/* Watermark */}
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
              <label className="flex items-center justify-between font-bold text-white">
                <span>Marca de Agua Corporativa</span>
                <input
                  type="checkbox"
                  checked={wmDraft.enabled}
                  onChange={(e) => setWmDraft({ ...wmDraft, enabled: e.target.checked })}
                  className="accent-indigo-600"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={wmDraft.text}
                  onChange={(e) => setWmDraft({ ...wmDraft, text: e.target.value })}
                  placeholder="Texto marca de agua"
                  className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                />
                <label className="flex items-center gap-2 text-slate-300">
                  <span>Mosaico repetido</span>
                  <input
                    type="checkbox"
                    checked={wmDraft.tiled}
                    onChange={(e) => setWmDraft({ ...wmDraft, tiled: e.target.checked })}
                  />
                </label>
              </div>
            </div>

            {/* Headers & Footers */}
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
              <label className="flex items-center justify-between font-bold text-white">
                <span>Encabezados y Pies Dinámicos (usa {'{page}'}, {'{total}'}, {'{date}'})</span>
                <input
                  type="checkbox"
                  checked={hfDraft.enabled}
                  onChange={(e) => setHfDraft({ ...hfDraft, enabled: e.target.checked })}
                  className="accent-indigo-600"
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={hfDraft.headerLeft}
                  onChange={(e) => setHfDraft({ ...hfDraft, headerLeft: e.target.value })}
                  placeholder="Encabezado Izq."
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"
                />
                <input
                  type="text"
                  value={hfDraft.headerCenter}
                  onChange={(e) => setHfDraft({ ...hfDraft, headerCenter: e.target.value })}
                  placeholder="Encabezado Centro"
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"
                />
                <input
                  type="text"
                  value={hfDraft.headerRight}
                  onChange={(e) => setHfDraft({ ...hfDraft, headerRight: e.target.value })}
                  placeholder="Encabezado Der."
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"
                />
                <input
                  type="text"
                  value={hfDraft.footerLeft}
                  onChange={(e) => setHfDraft({ ...hfDraft, footerLeft: e.target.value })}
                  placeholder="Pie Izq."
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"
                />
                <input
                  type="text"
                  value={hfDraft.footerCenter}
                  onChange={(e) => setHfDraft({ ...hfDraft, footerCenter: e.target.value })}
                  placeholder="Pie Centro"
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"
                />
                <input
                  type="text"
                  value={hfDraft.footerRight}
                  onChange={(e) => setHfDraft({ ...hfDraft, footerRight: e.target.value })}
                  placeholder="Pág {page} de {total}"
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"
                />
              </div>
            </div>

            {/* Legal Bates Numbering */}
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
              <label className="flex items-center justify-between font-bold text-white">
                <span>Numeración Legal Bates (Foliado Judicial / Auditoría)</span>
                <input
                  type="checkbox"
                  checked={btDraft.enabled}
                  onChange={(e) => setBtDraft({ ...btDraft, enabled: e.target.checked })}
                  className="accent-indigo-600"
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={btDraft.prefix}
                  onChange={(e) => setBtDraft({ ...btDraft, prefix: e.target.value })}
                  placeholder="Prefijo (ej. EXP-)"
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                />
                <input
                  type="number"
                  value={btDraft.startNumber}
                  onChange={(e) => setBtDraft({ ...btDraft, startNumber: Number(e.target.value) })}
                  placeholder="Inicio"
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                />
                <select
                  value={btDraft.position}
                  onChange={(e) => setBtDraft({ ...btDraft, position: e.target.value as BatesConfig['position'] })}
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"
                >
                  <option value="top-right">Arriba Derecha</option>
                  <option value="top-left">Arriba Izquierda</option>
                  <option value="bottom-right">Abajo Derecha</option>
                  <option value="bottom-left">Abajo Izquierda</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300">
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateWatermarkBates(wmDraft, hfDraft, btDraft);
                  onClose();
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold"
              >
                <Check className="w-3.5 h-3.5" /> Aplicar al Documento
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 7: CREATE PDF FROM MARKDOWN */}
      {modal === 'markdown-create' && (
        <div className="w-full max-w-xl rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-slate-950 border-b border-slate-800">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <FilePlus2 className="w-4 h-4 text-emerald-400" />
              <span>Compilar Nuevo PDF desde Markdown / Notas</span>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-5 space-y-3 text-xs">
            <input
              type="text"
              value={mdTitle}
              onChange={(e) => setMdTitle(e.target.value)}
              placeholder="Nombre del documento"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
            />
            <textarea
              rows={10}
              value={mdBody}
              onChange={(e) => setMdBody(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-slate-200 font-mono"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300">
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const bytes = await createPdfFromMarkdownText(mdTitle, mdBody);
                  onCreateNewTabFromBytes(`${mdTitle}.pdf`, bytes);
                  onClose();
                }}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
              >
                Generar PDF y Abrir Pestaña
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 8: COMMAND PALETTE (CTRL+K) */}
      {modal === 'command' && (
        <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
          <div className="flex items-center gap-2.5 px-4 py-3 bg-slate-950 border-b border-slate-800">
            <Search className="w-4 h-4 text-indigo-400" />
            <input
              type="text"
              autoFocus
              value={cmdQuery}
              onChange={(e) => setCmdQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') onClose();
              }}
              placeholder="Escribe cualquier herramienta o acción (ej. OCR, PII, Bates, Word, Mapa Mental)..."
              className="flex-1 bg-transparent text-sm text-white focus:outline-none"
            />
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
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
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-slate-200 hover:bg-indigo-600 hover:text-white transition-colors"
                >
                  <span className="font-medium">{cmd.label}</span>
                  <span className="text-[10px] font-mono opacity-75">{cmd.category}</span>
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};
