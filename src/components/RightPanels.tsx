import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  KeyRound,
  Network,
  Play,
  Send,
  Settings2,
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
import { P2PCollabPanel } from './P2PCollabPanel';
import { CollabChatMessage, PeerPresence } from '../services/p2pCollab';
import {
  AiChatMessage,
  AiConfig,
  CryptoSealInfo,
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
  generateCryptographicSeal,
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
  onSetCryptoSeal: (seal: CryptoSealInfo) => void;
  onUpdateTables: (tables: ExtractedTable[]) => void;
  onExportExcel: (tables?: ExtractedTable[]) => void;
  onJumpToPage: (pageIndex: number) => void;
  onRunPipeline: (pipelineId: string) => void;
  collabProps: {
    isConnected: boolean;
    roomCode: string;
    statusText: string;
    userName: string;
    userColor: string;
    onChangeUserName: (name: string) => void;
    onCreateRoom: () => void;
    onJoinRoom: (code: string) => void;
    onLeaveRoom: () => void;
    onBroadcastMyPage: () => void;
    peers: PeerPresence[];
    chatMessages: CollabChatMessage[];
    onSendChat: (text: string) => void;
  };
}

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
  onSetCryptoSeal,
  onUpdateTables,
  onExportExcel,
  onJumpToPage,
  onRunPipeline,
  collabProps,
}) => {
  const [aiConfig, setAiConfig] = useState<AiConfig>({
    provider: 'local-heuristic',
    endpoint: '',
    apiKey: '',
    model: '',
  });
  const [showAiSettings, setShowAiSettings] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Motor de Inteligencia Documental activo (100% Local Zero-Cloud). Pídeme un resumen ejecutivo, auditoría de riesgos legales, detección de PII o conecta tu propio modelo Ollama/Gemini/OpenAI.',
      timestamp: 'Ahora',
    },
  ]);

  const [selectedTableIdx, setSelectedTableIdx] = useState(0);
  const [chartColIdx, setChartColIdx] = useState(1);

  const [signerName, setSignerName] = useState('Elena Vargas Montoya');
  const [signerRole, setSignerRole] = useState('Directora de Seguridad & Compliance');
  const [ranPipelines, setRanPipelines] = useState<Record<string, boolean>>({});

  const insights = useMemo(() => analyzeDocumentLocally(tab), [tab.nativeTextBlocks, tab.pageCount]);
  const mindMap = useMemo(() => buildDocumentMindMap(tab), [tab.nativeTextBlocks, tab.bookmarks, tab.extractedTables]);
  const piiList = useMemo(() => scanDocumentForPii(tab.nativeTextBlocks), [tab.nativeTextBlocks]);

  if (panel === 'none') return null;

  const sendQuestion = async (qText: string) => {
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
    setIsAiLoading(true);
    try {
      const res = await queryDocumentAssistant(clean, tab, aiConfig);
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
    } finally {
      setIsAiLoading(false);
    }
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
            <rect x="510" y="${ly}" width="220" height="20" rx="5" fill="#1e293b" stroke="#475569"/>
            <text x="520" y="${ly + 14}" fill="#e2e8f0" font-family="sans-serif" font-size="11">${lf.label.replace(/[<>&]/g, '')}</text>`;
          })
          .join('');
        return `<line x1="210" y1="${svgHeight / 2}" x2="265" y2="${by + 16}" stroke="#818cf8" stroke-width="2"/>
        <rect x="265" y="${by}" width="195" height="32" rx="7" fill="#312e81" stroke="#6366f1"/>
        <text x="276" y="${by + 20}" fill="#ffffff" font-family="sans-serif" font-size="11" font-weight="bold">${b.label.replace(/[<>&]/g, '')}</text>
        ${leavesXml}`;
      })
      .join('\n');

    const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="${svgHeight}" style="background:#0f172a">
      <rect x="20" y="${svgHeight / 2 - 22}" width="190" height="44" rx="10" fill="#4f46e5"/>
      <text x="32" y="${svgHeight / 2 + 4}" fill="#ffffff" font-family="sans-serif" font-size="12" font-weight="bold">${mindMap.label.replace(/[<>&]/g, '')}</text>
      ${branchXml}
    </svg>`;
    triggerBlobDownload(new Blob([svgStr], { type: 'image/svg+xml' }), `${tab.name.replace(/\.pdf$/i, '')}_mapa_mental.svg`);
  };

  return (
    <aside className="w-80 lg:w-96 h-full bg-slate-900 border-l border-slate-800 flex flex-col shrink-0 z-20">
      {/* Right Drawer Top Tabs + Close */}
      <div className="flex items-center justify-between px-3 py-2 bg-slate-950 border-b border-slate-800">
        <div className="flex items-center gap-1">
          {[
            { id: 'ai' as const, icon: <Bot className="w-3.5 h-3.5" />, title: 'IA' },
            { id: 'collab' as const, icon: <Users className="w-3.5 h-3.5" />, title: 'P2P' },
            { id: 'mindmap' as const, icon: <Network className="w-3.5 h-3.5" />, title: 'Mapa' },
            { id: 'tables' as const, icon: <Table2 className="w-3.5 h-3.5" />, title: 'Tablas' },
            { id: 'security' as const, icon: <ShieldCheck className="w-3.5 h-3.5" />, title: 'Seg.' },
            { id: 'pipelines' as const, icon: <Workflow className="w-3.5 h-3.5" />, title: 'Macros' },
            { id: 'properties' as const, icon: <Sliders className="w-3.5 h-3.5" />, title: 'Prop.' },
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setPanel(btn.id)}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                panel === btn.id ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              {btn.icon}
              <span className="hidden xl:inline">{btn.title}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setPanel('none')}
          className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* PANEL 0: P2P REAL-TIME WEBRTC COLLABORATION */}
      {panel === 'collab' && <P2PCollabPanel {...collabProps} />}

      {/* PANEL 1: AI DOCUMENT INTELLIGENCE + BYOM */}
      {panel === 'ai' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-3 border-b border-slate-800 bg-slate-900/80 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-300">
                <Sparkles className="w-4 h-4" />
                <span>Inteligencia Documental Híbrida</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAiSettings((s) => !s)}
                className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <Settings2 className="w-3 h-3" /> BYOM
              </button>
            </div>

            {showAiSettings && (
              <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-2 text-xs">
                <label className="block">
                  <span className="text-[10px] text-slate-400 uppercase">Motor IA</span>
                  <select
                    value={aiConfig.provider}
                    onChange={(e) => setAiConfig((c) => ({ ...c, provider: e.target.value as AiConfig['provider'] }))}
                    className="w-full mt-0.5 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200"
                  >
                    <option value="local-heuristic">100% Local Offline (Sin API Key)</option>
                    <option value="ollama">Ollama Local (http://localhost:11434)</option>
                    <option value="gemini">Google Gemini API (BYOM)</option>
                    <option value="openai">OpenAI / Compatible Endpoint (BYOM)</option>
                  </select>
                </label>
                {aiConfig.provider !== 'local-heuristic' && (
                  <>
                    <input
                      type="text"
                      value={aiConfig.model}
                      onChange={(e) => setAiConfig((c) => ({ ...c, model: e.target.value }))}
                      placeholder={
                        aiConfig.provider === 'ollama'
                          ? 'Modelo (ej. llama3.2)'
                          : aiConfig.provider === 'gemini'
                            ? 'Modelo (ej. gemini-2.5-flash)'
                            : 'Modelo (ej. gpt-4o-mini)'
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200"
                    />
                    {aiConfig.provider !== 'ollama' && (
                      <input
                        type="password"
                        value={aiConfig.apiKey}
                        onChange={(e) => setAiConfig((c) => ({ ...c, apiKey: e.target.value }))}
                        placeholder="API Key (guardada solo en memoria)"
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200"
                      />
                    )}
                    {(aiConfig.provider === 'ollama' || aiConfig.provider === 'openai') && (
                      <input
                        type="text"
                        value={aiConfig.endpoint}
                        onChange={(e) => setAiConfig((c) => ({ ...c, endpoint: e.target.value }))}
                        placeholder={
                          aiConfig.provider === 'ollama'
                            ? 'http://localhost:11434/api/chat'
                            : 'https://api.openai.com/v1/chat/completions'
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200"
                      />
                    )}
                  </>
                )}
              </div>
            )}

            {/* Quick Action Prompts */}
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'Resumen Ejecutivo', q: 'Dame un resumen ejecutivo del documento' },
                { label: 'Auditar Riesgos', q: 'Haz una auditoría de riesgos y penalizaciones legales' },
                { label: 'Escanear PII RGPD', q: '¿Qué datos personales sensibles PII contiene?' },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => sendQuestion(chip.q)}
                  className="text-[11px] px-2 py-1 rounded-full bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 border border-violet-500/30"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* Instant Metrics Strip */}
          <div className="grid grid-cols-3 gap-1.5 p-2.5 bg-slate-950/60 border-b border-slate-800 text-center">
            <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
              <div className="text-xs font-bold text-white">{insights.wordCount}</div>
              <div className="text-[10px] text-slate-400">Palabras</div>
            </div>
            <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
              <div className="text-xs font-bold text-amber-400">{insights.riskFindings.length}</div>
              <div className="text-[10px] text-slate-400">Alertas Legales</div>
            </div>
            <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
              <div className="text-xs font-bold text-rose-400">{insights.piiCount}</div>
              <div className="text-[10px] text-slate-400">Datos PII</div>
            </div>
          </div>

          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`p-2.5 rounded-xl text-xs whitespace-pre-line leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-indigo-600 text-white ml-6'
                    : 'bg-slate-950 border border-slate-800 text-slate-200 mr-2'
                }`}
              >
                <div>{m.content}</div>
                {m.citations && m.citations.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2 pt-2 border-t border-slate-800">
                    {m.citations.map((pg) => (
                      <button
                        key={pg}
                        type="button"
                        onClick={() => onJumpToPage(pg - 1)}
                        className="px-2 py-0.5 rounded bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-300 font-mono text-[10px]"
                      >
                        Ir a Pág. {pg}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {isAiLoading && (
              <div className="text-xs text-violet-300 animate-pulse px-2">Analizando estructura documental...</div>
            )}
          </div>

          {/* Input Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(chatInput);
            }}
            className="p-2.5 border-t border-slate-800 bg-slate-950 flex items-center gap-1.5"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Pregunta sobre cláusulas, cifras, PII..."
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white"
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
              <h3 className="text-xs font-bold text-white">Grafo & Mapa Mental del PDF</h3>
              <p className="text-[11px] text-slate-400">Haz clic en cualquier nodo para saltar a su sección.</p>
            </div>
            <button
              type="button"
              onClick={exportMindMapSvg}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-medium"
            >
              <Download className="w-3 h-3" /> SVG
            </button>
          </div>

          {/* Root Node */}
          <div className="p-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-bold text-xs shadow">
            {mindMap.label}
          </div>

          {/* Branches */}
          <div className="space-y-2.5 pl-3 border-l-2 border-indigo-500/40">
            {mindMap.children.map((branch) => (
              <div key={branch.id} className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => onJumpToPage(branch.pageIndex)}
                  className="w-full text-left p-2 rounded-lg bg-slate-950 border border-slate-800 hover:border-indigo-500 transition-colors flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-semibold text-slate-200 truncate">{branch.label}</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 shrink-0">
                    P.{branch.pageIndex + 1}
                  </span>
                </button>

                {branch.children.length > 0 && (
                  <div className="pl-3 space-y-1 border-l border-slate-700">
                    {branch.children.map((leaf) => (
                      <button
                        key={leaf.id}
                        type="button"
                        onClick={() => onJumpToPage(leaf.pageIndex)}
                        className={`w-full text-left px-2.5 py-1 rounded text-[11px] flex items-center gap-1.5 ${
                          leaf.category === 'risk'
                            ? 'bg-rose-500/10 text-rose-300 border border-rose-500/25'
                            : leaf.category === 'table'
                              ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/25'
                              : 'bg-amber-500/10 text-amber-300 border border-amber-500/25'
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
              <h3 className="text-xs font-bold text-white">Extractor de Tablas & Gráficos</h3>
              <p className="text-[11px] text-slate-400">Edita celdas en vivo antes de exportar a Excel.</p>
            </div>
            <button
              type="button"
              onClick={() => onExportExcel(tab.extractedTables)}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> .XLSX
            </button>
          </div>

          {tab.extractedTables.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400 space-y-2">
              <p>No se detectaron tablas multicolumna automáticas en las páginas actuales.</p>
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
                className="px-3 py-1.5 rounded bg-indigo-600 text-white font-medium"
              >
                + Crear Hoja Vinculada
              </button>
            </div>
          ) : (
            <>
              <select
                value={selectedTableIdx}
                onChange={(e) => setSelectedTableIdx(Number(e.target.value))}
                className="w-full text-xs bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200"
              >
                {tab.extractedTables.map((t, i) => (
                  <option key={t.id} value={i}>
                    {t.title} ({t.rows.length} filas)
                  </option>
                ))}
              </select>

              {activeTable && (
                <>
                  {/* Editable Data Grid */}
                  <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950">
                    <table className="w-full text-[11px] border-collapse">
                      <thead>
                        <tr className="bg-slate-800 text-slate-200">
                          {activeTable.headers.map((h, cIdx) => (
                            <th key={cIdx} className="p-1.5 border border-slate-700 font-semibold text-left">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {activeTable.rows.map((row, rIdx) => (
                          <tr key={rIdx} className="border-b border-slate-800/80">
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="p-0.5 border border-slate-800">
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
                                  className="w-full bg-transparent px-1 py-0.5 text-slate-200 focus:bg-slate-900 focus:outline-none font-mono"
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Interactive Live Bar Chart Builder */}
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-indigo-300 flex items-center gap-1">
                        <BarChart3 className="w-3.5 h-3.5" /> Gráfico en Vivo
                      </span>
                      <select
                        value={chartColIdx}
                        onChange={(e) => setChartColIdx(Number(e.target.value))}
                        className="text-[11px] bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-slate-200"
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
                              <div className="flex justify-between text-[10px] font-mono">
                                <span className="text-slate-300">{d.label}</span>
                                <span className="text-emerald-400 font-semibold">{d.val.toLocaleString('es-ES')}</span>
                              </div>
                              <div className="w-full h-2.5 bg-slate-900 rounded-full overflow-hidden">
                                <div
                                  style={{ width: `${Math.min(100, (d.val / maxVal) * 100)}%` }}
                                  className="h-full bg-gradient-to-r from-indigo-500 to-emerald-400 rounded-full transition-all"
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

      {/* PANEL 4: SECURITY, PII AUTO-REDACT, METADATA SANITIZER & CRYPTO SEAL */}
      {panel === 'security' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {/* PII Auto-Redaction Box */}
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-rose-400 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" /> Escáner Inteligente PII ({piiList.length})
              </span>
              {piiList.length > 0 && (
                <button
                  type="button"
                  onClick={() => onAddObjects(piiDetectionsToRedactionObjects(piiList, false))}
                  className="text-[11px] px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-medium"
                >
                  Marcar Todos
                </button>
              )}
            </div>

            {piiList.length === 0 ? (
              <p className="text-[11px] text-slate-400">No se detectaron NIF, IBAN, tarjetas o teléfonos expuestos.</p>
            ) : (
              <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                {piiList.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => onJumpToPage(item.pageIndex)}
                    className="flex items-center justify-between px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 text-[11px] cursor-pointer"
                  >
                    <div className="truncate">
                      <span className="font-bold text-rose-300 mr-1.5">[{item.category}]</span>
                      <span className="font-mono text-slate-300">{item.matchedValue}</span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">P.{item.pageIndex + 1}</span>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={onApplyAllRedactions}
              className="w-full py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-semibold"
            >
              Aplicar Censura Irreversible (Quemado Pixel)
            </button>
          </div>

          {/* WebCrypto ECDSA P-256 + SHA-256 Seal */}
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
              <KeyRound className="w-4 h-4" />
              <span>Sello Criptográfico ECDSA P-256 + SHA-256</span>
            </div>
            <input
              type="text"
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
              placeholder="Nombre del Firmante"
              className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-xs text-slate-200"
            />
            <input
              type="text"
              value={signerRole}
              onChange={(e) => setSignerRole(e.target.value)}
              placeholder="Cargo / Entidad"
              className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-xs text-slate-200"
            />
            <button
              type="button"
              onClick={async () => {
                const seal = await generateCryptographicSeal(tab.pdfBytes, signerName, signerRole);
                onSetCryptoSeal(seal);
              }}
              className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
            >
              Generar Sello Criptográfico Verificable
            </button>

            {tab.cryptoSeal && (
              <div className="p-2 rounded bg-emerald-950/40 border border-emerald-500/30 text-[10px] font-mono text-emerald-200 space-y-1">
                <div className="font-sans font-bold text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Documento Sellado Localmente
                </div>
                <div className="truncate">SHA-256: {tab.cryptoSeal.sha256Hash}</div>
                <div>Key Fingerprint: {tab.cryptoSeal.publicKeyFingerprint}</div>
                <button
                  type="button"
                  onClick={() =>
                    triggerBlobDownload(
                      new Blob([JSON.stringify(tab.cryptoSeal, null, 2)], { type: 'application/json' }),
                      `${tab.name.replace(/\.pdf$/i, '')}_certificado_sha256.json`
                    )
                  }
                  className="mt-1 underline text-emerald-300 hover:text-white font-sans"
                >
                  Descargar Certificado Criptográfico (.json)
                </button>
              </div>
            )}
          </div>

          {/* Metadata Inspector & Sanitizer */}
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">Metadatos Internos PDF</span>
              <button
                type="button"
                onClick={onSanitizeMetadata}
                className="text-[11px] text-amber-400 hover:underline"
              >
                Limpiar Todo
              </button>
            </div>
            {(['title', 'author', 'subject', 'keywords'] as const).map((field) => (
              <input
                key={field}
                type="text"
                value={tab.metadata[field]}
                onChange={(e) => onUpdateMetadata({ ...tab.metadata, [field]: e.target.value })}
                placeholder={`Metadato: ${field}`}
                className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-xs text-slate-200"
              />
            ))}
          </div>
        </div>
      )}

      {/* PANEL 5: VISUAL MACRO PIPELINES */}
      {panel === 'pipelines' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <div>
            <h3 className="text-xs font-bold text-white">Macro-Pipelines Documentales</h3>
            <p className="text-[11px] text-slate-400">
              Automatiza flujos legales y de seguridad complejos en un solo clic.
            </p>
          </div>

          {MACRO_PIPELINES.map((pipe) => (
            <div key={pipe.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-semibold">
                  {pipe.badge}
                </span>
                {ranPipelines[pipe.id] && (
                  <span className="text-[10px] text-emerald-400 flex items-center gap-1 font-medium">
                    <CheckCircle2 className="w-3 h-3" /> Ejecutado
                  </span>
                )}
              </div>
              <h4 className="text-xs font-bold text-white">{pipe.name}</h4>
              <p className="text-[11px] text-slate-400 leading-relaxed">{pipe.description}</p>
              <ul className="space-y-1 text-[11px] text-slate-300">
                {pipe.steps.map((st, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <span className="text-indigo-400 font-mono">{idx + 1}.</span>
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
                className="w-full py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" /> Ejecutar Pipeline Ahora
              </button>
            </div>
          ))}
        </div>
      )}

      {/* PANEL 6: SELECTED OBJECT PROPERTIES */}
      {panel === 'properties' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <h3 className="text-xs font-bold text-white">Propiedades del Elemento</h3>
          {!selectedObject ? (
            <p className="text-xs text-slate-400">
              Selecciona cualquier anotación, sello, firma, campo de formulario o medición sobre la página para ajustar sus propiedades.
            </p>
          ) : (
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="uppercase font-mono text-indigo-300 font-bold">{selectedObject.kind}</span>
                <button
                  type="button"
                  onClick={() => onDeleteObject(selectedObject.id)}
                  className="flex items-center gap-1 text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Eliminar
                </button>
              </div>

              {selectedObject.text !== undefined && (
                <label className="block space-y-1">
                  <span className="text-slate-400">Contenido / Texto</span>
                  <textarea
                    rows={3}
                    value={selectedObject.text}
                    onChange={(e) => onUpdateObject(selectedObject.id, { text: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-slate-200"
                  />
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-slate-400">Color Principal</span>
                <input
                  type="color"
                  value={selectedObject.color}
                  onChange={(e) => onUpdateObject(selectedObject.id, { color: e.target.value })}
                  className="w-full h-8 bg-slate-900 border border-slate-700 rounded cursor-pointer"
                />
              </label>

              {selectedObject.kind === 'form-field' && (
                <>
                  <label className="block space-y-1">
                    <span className="text-slate-400">Nombre Técnico del Campo AcroForm</span>
                    <input
                      type="text"
                      value={selectedObject.fieldName || ''}
                      onChange={(e) => onUpdateObject(selectedObject.id, { fieldName: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200 font-mono"
                    />
                  </label>
                  {selectedObject.fieldType === 'dropdown' && (
                    <label className="block space-y-1">
                      <span className="text-slate-400">Opciones (separadas por coma)</span>
                      <input
                        type="text"
                        value={(selectedObject.fieldOptions || []).join(', ')}
                        onChange={(e) =>
                          onUpdateObject(selectedObject.id, {
                            fieldOptions: e.target.value.split(',').map((s) => s.trim()),
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200"
                      />
                    </label>
                  )}
                </>
              )}
            </div>
          )}

          {insights.riskFindings.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-1.5">
              <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" /> Cláusulas Relevantes Detectadas
              </div>
              {insights.riskFindings.slice(0, 3).map((rf) => (
                <button
                  key={rf.id}
                  type="button"
                  onClick={() => onJumpToPage(rf.pageNumber - 1)}
                  className="w-full text-left text-[11px] text-slate-300 hover:text-white truncate block"
                >
                  • [Pág. {rf.pageNumber}] {rf.category}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
