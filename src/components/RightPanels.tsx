import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Network,
  Play,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Table2,
  Trash2,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { KIND_LABELS } from './ui';
import { P2PCollabPanel } from './P2PCollabPanel';
import { FingerprintCard } from './FingerprintCard';
import type { CollabPanelProps } from '../hooks/useCollabRoom';
import {
  AiChatMessage,
  DocumentTab,
  ExtractedTable,
  PdfMetadataInfo,
  PdfOverlayObject,
  RightPanelId,
} from '../types/pdf';
import {
  MACRO_PIPELINES,
  analyzeDocumentLocally,
  buildDocumentMindMap,
  queryDocumentAssistant,
} from '../services/beyondIntelligence';
import {
  piiDetectionsToRedactionObjects,
  scanDocumentForPii,
} from '../services/securityAndPii';
import { triggerBlobDownload } from '../services/conversionAndOcr';

interface RightPanelsProps {
  panel: RightPanelId;
  setPanel: (p: RightPanelId) => void;
  tab: DocumentTab;
  selectedObject: PdfOverlayObject | null;
  onUpdateObject: (id: string, patch: Partial<PdfOverlayObject>) => void;
  onDeleteObject: (id: string) => void;
  onAddObjects: (objs: PdfOverlayObject[]) => void;
  onApplyAllRedactions: () => void;
  onUpdateMetadata: (meta: PdfMetadataInfo) => void;
  onSanitizeMetadata: () => void;
  onDownloadPdf: () => Promise<{ name: string; bytes: Uint8Array } | null>;
  onUpdateTables: (tables: ExtractedTable[]) => void;
  onExportExcel: (tables?: ExtractedTable[]) => void;
  onJumpToPage: (pageIndex: number) => void;
  onRunPipeline: (pipelineId: string) => void;
  collabProps: CollabPanelProps;
}

const EMPTY_SOURCE: Pick<DocumentTab, 'nativeTextBlocks' | 'bookmarks' | 'extractedTables'> = {
  nativeTextBlocks: [],
  bookmarks: [],
  extractedTables: [],
};

export const RightPanels: React.FC<RightPanelsProps> = ({
  panel,
  setPanel,
  tab,
  selectedObject,
  onUpdateObject,
  onDeleteObject,
  onAddObjects,
  onApplyAllRedactions,
  onUpdateMetadata,
  onSanitizeMetadata,
  onDownloadPdf,
  onUpdateTables,
  onExportExcel,
  onJumpToPage,
  onRunPipeline,
  collabProps,
}) => {
  const [chatInput, setChatInput] = useState('');
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabsRef.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [panel]);

  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Pregúntame sobre este documento: puedo resumirlo, buscar cláusulas de riesgo o localizar datos personales. Todo ocurre en tu dispositivo.',
      timestamp: 'Ahora',
    },
  ]);

  const [selectedTableIdx, setSelectedTableIdx] = useState(0);
  const [chartColIdx, setChartColIdx] = useState(1);

  const [ranPipelines, setRanPipelines] = useState<Record<string, boolean>>({});

  // Con el panel cerrado no se analiza nada: en documentos largos se nota.
  const { nativeTextBlocks, bookmarks, extractedTables } = panel === 'none' ? EMPTY_SOURCE : tab;
  const { name, metadata, pageCount } = tab;
  const reading = tab.textPendingFrom !== undefined;
  const insights = useMemo(() => analyzeDocumentLocally({ nativeTextBlocks }), [nativeTextBlocks]);
  const mindMap = useMemo(
    () => buildDocumentMindMap({ name, metadata, pageCount, nativeTextBlocks, bookmarks, extractedTables }),
    [name, metadata, pageCount, nativeTextBlocks, bookmarks, extractedTables]
  );
  const piiList = useMemo(() => scanDocumentForPii(nativeTextBlocks), [nativeTextBlocks]);

  if (panel === 'none') return null;

  const sendQuestion = (qText: string) => {
    const clean = qText.trim();
    if (!clean) return;
    const userMsg: AiChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
      timestamp: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((prev) => [...prev, userMsg]);
    setChatInput('');
    const res = queryDocumentAssistant(clean, tab);
    setMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.answer,
        citations: res.citations,
        timestamp: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  const activeTable = tab.extractedTables[selectedTableIdx] || tab.extractedTables[0];

  const exportMindMapSvg = () => {
    const branches = mindMap.children;
    const svgHeight = Math.max(420, branches.length * 95 + 80);
    const branchXml = branches
      .map((b, i) => {
        const by = 65 + i * 88;
        const leavesXml = b.children
          .map((lf, j) => {
            const ly = by - 16 + j * 24;
            return `<line x1="460" y1="${by + 16}" x2="510" y2="${ly + 10}" stroke="#6366f1" stroke-width="1.5"/>
            <rect x="510" y="${ly}" width="220" height="20" rx="5" fill="#ffffff" stroke="#cbd5e1"/>
            <text x="520" y="${ly + 14}" fill="#1e293b" font-family="sans-serif" font-size="11">${lf.label.replace(/[<>&]/g, '')}</text>`;
          })
          .join('');
        return `<line x1="210" y1="${svgHeight / 2}" x2="265" y2="${by + 16}" stroke="#6366f1" stroke-width="2"/>
        <rect x="265" y="${by}" width="195" height="32" rx="7" fill="#eef2ff" stroke="#6366f1"/>
        <text x="276" y="${by + 20}" fill="#312e81" font-family="sans-serif" font-size="11" font-weight="bold">${b.label.replace(/[<>&]/g, '')}</text>
        ${leavesXml}`;
      })
      .join('\n');

    const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="${svgHeight}" style="background:#f8fafc">
      <rect x="20" y="${svgHeight / 2 - 22}" width="190" height="44" rx="10" fill="#4f46e5"/>
      <text x="32" y="${svgHeight / 2 + 4}" fill="#ffffff" font-family="sans-serif" font-size="12" font-weight="bold">${mindMap.label.replace(/[<>&]/g, '')}</text>
      ${branchXml}
    </svg>`;
    triggerBlobDownload(new Blob([svgStr], { type: 'image/svg+xml' }), `${tab.name.replace(/\.pdf$/i, '')}_mapa_mental.svg`);
  };

  return (
    <>
      <div
        onClick={() => setPanel('none')}
        className="fixed inset-0 bg-black/40 z-30 lg:hidden"
      />
      <aside className="touch-area fixed inset-x-0 bottom-0 z-40 h-[72dvh] rounded-t-2xl overflow-hidden shadow-2xl anim-sheet md:left-auto md:right-0 md:inset-y-0 md:h-full md:rounded-none lg:static lg:shadow-none lg:[animation:none] lg:z-auto md:w-96 lg:w-80 xl:w-96 bg-app-panel md:border-l border-app-border flex flex-col shrink-0">
      {/* Right Drawer Top Tabs + Close */}
      <div className="flex items-center justify-between gap-1.5 px-2.5 py-2 bg-app-topbar border-b border-app-border">
        <div ref={tabsRef} className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto no-scrollbar">
          {[
            { id: 'ai' as const, icon: <Bot className="w-3.5 h-3.5" />, title: 'Asistente' },
            { id: 'collab' as const, icon: <Users className="w-3.5 h-3.5" />, title: 'Colaborar' },
            { id: 'mindmap' as const, icon: <Network className="w-3.5 h-3.5" />, title: 'Mapa mental' },
            { id: 'tables' as const, icon: <Table2 className="w-3.5 h-3.5" />, title: 'Tablas' },
            { id: 'security' as const, icon: <ShieldCheck className="w-3.5 h-3.5" />, title: 'Seguridad' },
            { id: 'pipelines' as const, icon: <Workflow className="w-3.5 h-3.5" />, title: 'Automatizar' },
            { id: 'properties' as const, icon: <Sliders className="w-3.5 h-3.5" />, title: 'Propiedades' },
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setPanel(btn.id)}
              title={btn.title}
              aria-label={btn.title}
              aria-pressed={panel === btn.id}
              className={`btn-icon shrink-0 ${
                panel === btn.id ? '!w-auto !px-2.5 gap-1.5 !bg-app-accentsoft !text-app-accent' : ''
              }`}
            >
              {btn.icon}
              {panel === btn.id && <span className="text-xs font-medium whitespace-nowrap">{btn.title}</span>}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setPanel('none')}
          title="Ocultar panel derecho"
          aria-label="Ocultar panel derecho"
          className="btn-icon shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* PANEL 0: P2P REAL-TIME WEBRTC COLLABORATION */}
      {panel === 'collab' && <P2PCollabPanel {...collabProps} />}

      {/* PANEL 1: ASISTENTE DEL DOCUMENTO */}
      {panel === 'ai' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-3 border-b border-app-border bg-app-panel space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-app-accent">
                <Sparkles className="w-4 h-4" />
                <span>Asistente del documento</span>
              </div>
              <span className="text-xs px-2 py-0.5 rounded-full bg-app-accentsoft text-app-accent font-semibold">
                En tu dispositivo
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'Resumen', q: 'Dame un resumen ejecutivo del documento' },
                { label: 'Riesgos', q: 'Haz una auditoría de riesgos y penalizaciones legales' },
                { label: 'Datos personales', q: '¿Qué datos personales contiene?' },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => sendQuestion(chip.q)}
                  className="text-xs px-2.5 py-1 rounded-full bg-app-accentsoft hover:bg-app-accentsoft text-app-accent font-medium border border-app-accent/25"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 p-2.5 bg-app-topbar border-b border-app-border text-center">
            <div className="p-1.5 rounded-lg bg-app-panel border border-app-border">
              <div className="text-xs font-semibold text-app-text">{insights.wordCount}</div>
              <div className="text-xs text-app-muted">Palabras</div>
            </div>
            <div className="p-1.5 rounded-lg bg-app-panel border border-app-border">
              <div className="text-xs font-semibold text-app-warn">{insights.riskFindings.length}</div>
              <div className="text-xs text-app-muted">Avisos legales</div>
            </div>
            <div className="p-1.5 rounded-lg bg-app-panel border border-app-border">
              <div className="text-xs font-semibold text-app-danger">{insights.piiCount}</div>
              <div className="text-xs text-app-muted">Datos personales</div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`p-3 rounded-2xl text-xs whitespace-pre-line leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-app-accent text-white ml-6 shadow-2xs'
                    : 'bg-app-card border border-app-border text-app-text mr-2'
                }`}
              >
                <div>{m.content}</div>
                {m.citations && m.citations.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2 pt-2 border-t border-app-border">
                    {m.citations.map((pg) => (
                      <button
                        key={pg}
                        type="button"
                        onClick={() => onJumpToPage(pg - 1)}
                        className="px-2 py-0.5 rounded bg-app-accentsoft hover:bg-app-accentsoft text-app-accent font-semibold font-mono text-xs"
                      >
                        Ir a Pág. {pg}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(chatInput);
            }}
            className="p-2.5 border-t border-app-border bg-app-topbar flex items-center gap-1.5"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Pregunta sobre cláusulas, cifras, datos…"
              className="flex-1 bg-app-panel border border-app-border rounded-xl px-3 py-1.5 text-xs text-app-text placeholder:text-app-muted focus:outline-none focus:border-app-accent"
            />
            <button
              type="submit"
              className="p-2 rounded-xl bg-app-accent hover:bg-app-accenthover text-white shadow-2xs"
              title="Enviar consulta"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* PANEL 2: INTERACTIVE DOCUMENT MIND MAP */}
      {panel === 'mindmap' && (
        <div className="flex-1 flex flex-col min-h-0 p-3 space-y-3 overflow-y-auto">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-app-text">Mapa mental</h3>
              <p className="text-xs text-app-muted">Toca un apartado para ir a su página.</p>
            </div>
            <button
              type="button"
              onClick={exportMindMapSvg}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-app-accent hover:bg-app-accenthover text-white text-xs font-semibold"
            >
              <Download className="w-3 h-3" /> SVG
            </button>
          </div>

          <div className="p-3 rounded-xl bg-app-accent text-white font-semibold text-xs shadow-xs">
            {mindMap.label}
          </div>

          <div className="space-y-2.5 pl-3 border-l-2 border-app-accent/40">
            {mindMap.children.map((branch) => (
              <div key={branch.id} className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => onJumpToPage(branch.pageIndex)}
                  className="w-full text-left p-2.5 rounded-xl bg-app-card border border-app-border hover:border-app-accent transition-colors flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-semibold text-app-text truncate">{branch.label}</span>
                  <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-app-accentsoft text-app-accent font-semibold shrink-0">
                    P.{branch.pageIndex + 1}
                  </span>
                </button>

                {branch.children.length > 0 && (
                  <div className="pl-3 space-y-1 border-l border-app-borderstrong">
                    {branch.children.map((leaf) => (
                      <button
                        key={leaf.id}
                        type="button"
                        onClick={() => onJumpToPage(leaf.pageIndex)}
                        className={`w-full text-left px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                          leaf.category === 'risk'
                            ? 'bg-app-dangersoft text-app-danger border border-app-danger/25'
                            : leaf.category === 'table'
                              ? 'bg-app-accentsoft text-app-accent border border-app-accent/25'
                              : 'bg-app-warnsoft text-app-warn border border-app-warn/25'
                        }`}
                      >
                        <span className="truncate">{leaf.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PANEL 3: LIVE TABLE EXTRACTOR + EDITABLE GRID + INTERACTIVE CHART */}
      {panel === 'tables' && (
        <div className="flex-1 flex flex-col min-h-0 p-3 space-y-3 overflow-y-auto">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-app-text">Tablas</h3>
              <p className="text-xs text-app-muted">Corrige las celdas antes de exportar a Excel.</p>
            </div>
            <button
              type="button"
              onClick={() => onExportExcel(tab.extractedTables)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-app-accent hover:bg-app-accenthover text-white text-xs font-semibold"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> .XLSX
            </button>
          </div>

          {tab.extractedTables.length === 0 ? (
            <div className="p-4 rounded-xl bg-app-card border border-app-border text-xs text-app-sec space-y-2">
              <p>No se han encontrado tablas.</p>
              <button
                type="button"
                onClick={() =>
                  onUpdateTables([
                    {
                      id: `manual-${Date.now()}`,
                      pageIndex: tab.currentPage,
                      title: `Tabla Manual Pág. ${tab.currentPage + 1}`,
                      headers: ['Concepto', 'Valor_1', 'Valor_2'],
                      rows: [
                        ['Partida A', '1200', '1450'],
                        ['Partida B', '980', '1120'],
                      ],
                    },
                  ])
                }
                className="px-3 py-1.5 rounded-lg bg-app-accent text-white font-semibold"
              >
                + Crear Hoja Vinculada
              </button>
            </div>
          ) : (
            <>
              <select
                value={selectedTableIdx}
                onChange={(e) => setSelectedTableIdx(Number(e.target.value))}
                className="w-full text-xs bg-app-card border border-app-border rounded-lg px-2.5 py-1.5 text-app-text"
              >
                {tab.extractedTables.map((t, i) => (
                  <option key={t.id} value={i}>
                    {t.title} ({t.rows.length} filas)
                  </option>
                ))}
              </select>

              {activeTable && (
                <>
                  <div className="overflow-x-auto rounded-xl border border-app-border bg-app-panel">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-app-topbar text-app-text">
                          {activeTable.headers.map((h, cIdx) => (
                            <th key={cIdx} className="p-1.5 border border-app-border font-semibold text-left">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {activeTable.rows.map((row, rIdx) => (
                          <tr key={rIdx} className="border-b border-app-border">
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="p-0.5 border border-app-border">
                                <input
                                  type="text"
                                  value={cell}
                                  onChange={(e) => {
                                    const nextTables = tab.extractedTables.map((tbl, ti) => {
                                      if (ti !== selectedTableIdx) return tbl;
                                      const nextRows = tbl.rows.map((r, ri) =>
                                        ri === rIdx ? r.map((v, ci) => (ci === cIdx ? e.target.value : v)) : r
                                      );
                                      return { ...tbl, rows: nextRows };
                                    });
                                    onUpdateTables(nextTables);
                                  }}
                                  className="w-full bg-transparent px-1 py-0.5 text-app-text focus:bg-app-card focus:outline-none font-mono"
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="p-3 rounded-xl bg-app-card border border-app-border space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-app-accent flex items-center gap-1">
                        <BarChart3 className="w-3.5 h-3.5" /> Gráfico en Vivo
                      </span>
                      <select
                        value={chartColIdx}
                        onChange={(e) => setChartColIdx(Number(e.target.value))}
                        className="text-xs bg-app-panel border border-app-border rounded px-1.5 py-0.5 text-app-text"
                      >
                        {activeTable.headers.map((h, idx) =>
                          idx === 0 ? null : (
                            <option key={idx} value={idx}>
                              Serie: {h}
                            </option>
                          )
                        )}
                      </select>
                    </div>

                    {(() => {
                      const chartRows = activeTable.rows.filter((r) => !/total/i.test(r[0] || ''));
                      const parsed = chartRows.map((r) => ({
                        label: r[0] || '',
                        val: parseFloat((r[chartColIdx] || '0').replace(/[^0-9.-]/g, '')) || 0,
                      }));
                      const maxVal = Math.max(1, ...parsed.map((d) => d.val));

                      return (
                        <div className="space-y-1.5 pt-1">
                          {parsed.map((d, idx) => (
                            <div key={idx} className="space-y-0.5">
                              <div className="flex justify-between text-xs font-mono">
                                <span className="text-app-sec font-medium">{d.label}</span>
                                <span className="text-app-accent font-semibold">{d.val.toLocaleString('es-ES')}</span>
                              </div>
                              <div className="w-full h-2.5 bg-app-panel border border-app-border rounded-full overflow-hidden">
                                <div
                                  style={{ width: `${Math.min(100, (d.val / maxVal) * 100)}%` }}
                                  className="h-full bg-app-accent rounded-full transition-all"
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* PANEL 4: SECURITY, PII AUTO-REDACT, METADATA SANITIZER & HUELLA */}
      {panel === 'security' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          <div className="p-3 rounded-xl bg-app-card border border-app-border space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-app-danger flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" /> Datos personales ({piiList.length})
              </span>
              {piiList.length > 0 && !reading && (
                <button
                  type="button"
                  onClick={() => onAddObjects(piiDetectionsToRedactionObjects(piiList, false))}
                  className="text-xs px-2 py-0.5 rounded bg-app-danger hover:bg-app-dangerhover text-white font-semibold"
                >
                  Marcar todos
                </button>
              )}
            </div>

            {piiList.length === 0 ? (
              <p className="text-xs text-app-muted">
                {reading ? 'Todavía se está leyendo el documento…' : 'No se han encontrado NIF, IBAN, tarjetas ni teléfonos.'}
              </p>
            ) : (
              <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                {piiList.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => onJumpToPage(item.pageIndex)}
                    className="flex items-center justify-between px-2 py-1 rounded-lg bg-app-panel hover:bg-app-hover border border-app-border text-xs cursor-pointer"
                  >
                    <div className="truncate">
                      <span className="font-semibold text-app-danger mr-1.5">[{item.category}]</span>
                      <span className="font-mono text-app-text">{item.matchedValue}</span>
                    </div>
                    <span className="text-xs font-mono text-app-muted shrink-0">P.{item.pageIndex + 1}</span>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={onApplyAllRedactions}
              className="w-full py-1.5 rounded-lg bg-app-dangersoft hover:bg-app-dangersoft border border-app-danger/35 text-app-danger text-xs font-semibold"
            >
              Aplicar censura definitiva
            </button>
          </div>

          <FingerprintCard onDownload={onDownloadPdf} />

          <div className="p-3 rounded-xl bg-app-card border border-app-border space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-app-text">Datos internos del archivo</span>
              <button
                type="button"
                onClick={onSanitizeMetadata}
                className="text-xs font-semibold text-app-warn hover:underline"
              >
                Borrar todo
              </button>
            </div>
            {(['title', 'author', 'subject', 'keywords'] as const).map((field) => (
              <input
                key={field}
                type="text"
                value={tab.metadata[field]}
                onChange={(e) => onUpdateMetadata({ ...tab.metadata, [field]: e.target.value })}
                placeholder={{ title: 'Título', author: 'Autor', subject: 'Asunto', keywords: 'Palabras clave' }[field]}
                aria-label={{ title: 'Título', author: 'Autor', subject: 'Asunto', keywords: 'Palabras clave' }[field]}
                className="w-full bg-app-panel border border-app-border rounded-lg px-2 py-1 text-xs text-app-text"
              />
            ))}
          </div>
        </div>
      )}

      {/* PANEL 5: VISUAL MACRO PIPELINES */}
      {panel === 'pipelines' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <div>
            <h3 className="text-xs font-semibold text-app-text">Automatizar</h3>
            <p className="text-xs text-app-muted">
              Varios pasos seguidos con un solo botón.
            </p>
          </div>

          {MACRO_PIPELINES.map((pipe) => (
            <div key={pipe.id} className="p-3 rounded-xl bg-app-card border border-app-border space-y-2.5">
              <div className="flex items-center justify-between">
                {ranPipelines[pipe.id] && (
                  <span className="text-xs text-app-accent flex items-center gap-1 font-semibold">
                    <CheckCircle2 className="w-3 h-3" /> Ejecutado
                  </span>
                )}
              </div>
              <h4 className="text-xs font-semibold text-app-text">{pipe.name}</h4>
              <p className="text-xs text-app-sec leading-relaxed">{pipe.description}</p>
              <ul className="space-y-1 text-xs text-app-sec">
                {pipe.steps.map((st, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <span className="text-app-accent font-semibold font-mono">{idx + 1}.</span>
                    <span>{st}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => {
                  onRunPipeline(pipe.id);
                  setRanPipelines((p) => ({ ...p, [pipe.id]: true }));
                }}
                className="w-full py-1.5 rounded-lg bg-app-accent hover:bg-app-accenthover text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" /> Ejecutar
              </button>
            </div>
          ))}
        </div>
      )}

      {/* PANEL 6: SELECTED OBJECT PROPERTIES */}
      {panel === 'properties' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <h3 className="text-xs font-semibold text-app-text">Propiedades</h3>
          {!selectedObject ? (
            <p className="text-xs text-app-muted">
              Selecciona cualquier anotación, sello, firma, campo de formulario o medición sobre la página para ajustar sus propiedades.
            </p>
          ) : (
            <div className="p-3 rounded-xl bg-app-card border border-app-border space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">{KIND_LABELS[selectedObject.kind] ?? 'Elemento'}</span>
                <button
                  type="button"
                  onClick={() => onDeleteObject(selectedObject.id)}
                  className="flex items-center gap-1 text-app-danger font-semibold hover:underline"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Eliminar
                </button>
              </div>

              {selectedObject.text !== undefined && (
                <label className="block space-y-1">
                  <span className="text-app-sec font-medium">Texto</span>
                  <textarea
                    rows={3}
                    value={selectedObject.text}
                    onChange={(e) => onUpdateObject(selectedObject.id, { text: e.target.value })}
                    className="w-full bg-app-panel border border-app-border rounded-lg p-2 text-app-text"
                  />
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-app-sec font-medium">Color</span>
                <input
                  type="color"
                  value={selectedObject.color}
                  onChange={(e) => onUpdateObject(selectedObject.id, { color: e.target.value })}
                  className="w-full h-8 bg-app-panel border border-app-border rounded-lg cursor-pointer"
                />
              </label>

              {selectedObject.kind === 'form-field' && (
                <>
                  <label className="block space-y-1">
                    <span className="text-app-sec font-medium">Nombre del campo</span>
                    <input
                      type="text"
                      value={selectedObject.fieldName || ''}
                      onChange={(e) => onUpdateObject(selectedObject.id, { fieldName: e.target.value })}
                      className="w-full bg-app-panel border border-app-border rounded-lg px-2 py-1 text-app-text font-mono"
                    />
                  </label>
                  {selectedObject.fieldType === 'dropdown' && (
                    <label className="block space-y-1">
                      <span className="text-app-sec font-medium">Opciones (separadas por coma)</span>
                      <input
                        type="text"
                        value={(selectedObject.fieldOptions || []).join(', ')}
                        onChange={(e) =>
                          onUpdateObject(selectedObject.id, {
                            fieldOptions: e.target.value.split(',').map((s) => s.trim()),
                          })
                        }
                        className="w-full bg-app-panel border border-app-border rounded-lg px-2 py-1 text-app-text"
                      />
                    </label>
                  )}
                </>
              )}
            </div>
          )}

          {insights.riskFindings.length > 0 && (
            <div className="p-3 rounded-xl bg-app-warnsoft border border-app-warn/30 space-y-1.5">
              <div className="text-xs font-semibold text-app-warn flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" /> Cláusulas Relevantes Detectadas
              </div>
              {insights.riskFindings.slice(0, 3).map((rf) => (
                <button
                  key={rf.id}
                  type="button"
                  onClick={() => onJumpToPage(rf.pageNumber - 1)}
                  className="w-full text-left text-xs text-app-sec hover:text-app-text truncate block"
                >
                  • [Pág. {rf.pageNumber}] {rf.category}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      </aside>
    </>
  );
};
