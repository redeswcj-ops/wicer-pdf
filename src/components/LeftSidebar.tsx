import React, { useEffect, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Clock,
  Eye,
  EyeOff,
  FileStack,
  Layers,
  MessageSquare,
  Plus,
  RotateCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { DocumentTab, LeftPanelId, PdfOverlayObject } from '../types/pdf';
import { renderPdfPageToDataUrl } from '../services/pdfEngine';

interface LeftSidebarProps {
  panel: LeftPanelId;
  setPanel: (p: LeftPanelId) => void;
  tab: DocumentTab;
  pdfProxy: pdfjsLib.PDFDocumentProxy | null;
  onJumpToPage: (pageIndex: number) => void;
  onMovePage: (fromIndex: number, toIndex: number) => void;
  onRotatePage: (pageIndex: number) => void;
  onDeletePage: (pageIndex: number) => void;
  onAddBookmark: (title: string, pageIndex: number) => void;
  onAddCommentReply: (objectId: string, replyText: string) => void;
  onUpdateObject: (objectId: string, patch: Partial<PdfOverlayObject>) => void;
  onToggleLayerVisibility: (layerName: string) => void;
  onRestoreHistoryIndex: (idx: number) => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  panel,
  setPanel,
  tab,
  pdfProxy,
  onJumpToPage,
  onMovePage,
  onRotatePage,
  onDeletePage,
  onAddBookmark,
  onAddCommentReply,
  onUpdateObject,
  onToggleLayerVisibility,
  onRestoreHistoryIndex,
}) => {
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    if (!pdfProxy || panel !== 'thumbnails') return;

    (async () => {
      const urls: string[] = [];
      for (let i = 0; i < pdfProxy.numPages; i++) {
        const u = await renderPdfPageToDataUrl(pdfProxy, i, 0.24, 'image/jpeg');
        if (cancelled) return;
        urls.push(u);
      }
      if (!cancelled) setThumbs(urls);
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfProxy, panel, tab.pdfBytes]);

  const navItems: Array<{ id: LeftPanelId; icon: React.ReactNode; title: string; count?: number }> = [
    { id: 'thumbnails', icon: <FileStack className="w-4 h-4" />, title: 'Miniaturas de Páginas', count: tab.pageCount },
    { id: 'bookmarks', icon: <Bookmark className="w-4 h-4" />, title: 'Marcadores e Índice', count: tab.bookmarks.length },
    {
      id: 'comments',
      icon: <MessageSquare className="w-4 h-4" />,
      title: 'Comentarios y Revisión',
      count: tab.objects.filter((o) => ['sticky-note', 'callout', 'highlight', 'stamp'].includes(o.kind)).length,
    },
    { id: 'layers', icon: <Layers className="w-4 h-4" />, title: 'Capas e Historial' },
  ];

  const uniqueLayers = Array.from(new Set(tab.objects.map((o) => o.layerName || 'General')));

  return (
    <>
      {panel !== 'none' && (
        <div
          onClick={() => setPanel('none')}
          className="fixed inset-0 bg-slate-900/35 z-30 lg:hidden"
        />
      )}
      <aside
        className={`${
          panel === 'none'
            ? 'hidden lg:flex'
            : 'fixed inset-y-0 left-0 z-40 flex shadow-2xl lg:static lg:shadow-none'
        } h-full bg-app-panel border-r border-app-border shrink-0`}
      >
      {/* Vertical Rail */}
      <div className="w-11 flex flex-col items-center py-2 gap-2 bg-app-topbar border-r border-app-border">
        {navItems.map((item) => {
          const active = panel === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setPanel(active ? 'none' : item.id)}
              title={item.title}
              className={`relative p-2 rounded-lg transition-colors ${
                active ? 'bg-indigo-600 text-white shadow-2xs' : 'text-app-sec hover:bg-app-hover hover:text-app-text'
              }`}
            >
              {item.icon}
              {item.count !== undefined && item.count > 0 && (
                <span className="absolute -top-1 -right-1 text-[9px] font-bold px-1 rounded-full bg-app-panel text-indigo-600 border border-app-border">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Expanded Content Drawer */}
      {panel !== 'none' && (
        <div className="w-60 flex flex-col h-full bg-app-panel">
          {panel === 'thumbnails' && (
            <>
              <div className="px-3 py-2.5 border-b border-app-border flex items-center justify-between">
                <span className="text-xs font-bold text-app-text">Páginas ({tab.pageCount})</span>
                <button
                  type="button"
                  onClick={() => setPanel('none')}
                  className="p-1 text-app-muted hover:text-app-text rounded lg:hidden"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-3">
                {Array.from({ length: tab.pageCount }).map((_, idx) => {
                  const isCurrent = tab.currentPage === idx;
                  return (
                    <div
                      key={idx}
                      onClick={() => onJumpToPage(idx)}
                      className={`group p-2 rounded-xl border transition-all cursor-pointer ${
                        isCurrent
                          ? 'bg-indigo-500/12 border-indigo-500 shadow-2xs'
                          : 'bg-app-card border-app-border hover:border-app-borderstrong'
                      }`}
                    >
                      <div className="relative aspect-[1/1.414] bg-white rounded-md overflow-hidden mb-1.5 shadow-xs border border-black/5">
                        {thumbs[idx] ? (
                          <img src={thumbs[idx]} alt={`Pág ${idx + 1}`} className="w-full h-full object-contain" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                            Pág. {idx + 1}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-app-text">Página {idx + 1}</span>
                        <div
                          className="flex items-center gap-0.5 opacity-75 group-hover:opacity-100 text-app-sec"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMovePage(idx, idx - 1)}
                            className="p-1 hover:bg-app-hover rounded disabled:opacity-25"
                            title="Subir página"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === tab.pageCount - 1}
                            onClick={() => onMovePage(idx, idx + 1)}
                            className="p-1 hover:bg-app-hover rounded disabled:opacity-25"
                            title="Bajar página"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRotatePage(idx)}
                            className="p-1 hover:bg-app-hover rounded"
                            title="Rotar 90°"
                          >
                            <RotateCw className="w-3 h-3" />
                          </button>
                          {tab.pageCount > 1 && (
                            <button
                              type="button"
                              onClick={() => onDeletePage(idx)}
                              className="p-1 hover:bg-rose-500/15 text-rose-600 rounded"
                              title="Eliminar página"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {panel === 'bookmarks' && (
            <>
              <div className="px-3 py-2.5 border-b border-app-border flex items-center justify-between">
                <span className="text-xs font-bold text-app-text">Marcadores</span>
                <button
                  type="button"
                  onClick={() => {
                    const title = window.prompt('Título del nuevo marcador:', `Sección Pág. ${tab.currentPage + 1}`);
                    if (title?.trim()) onAddBookmark(title.trim(), tab.currentPage);
                  }}
                  className="flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" /> Añadir
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {tab.bookmarks.length === 0 ? (
                  <p className="text-xs text-app-muted p-3">No hay marcadores en este documento.</p>
                ) : (
                  tab.bookmarks.map((bm) => (
                    <button
                      key={bm.id}
                      type="button"
                      onClick={() => onJumpToPage(bm.pageIndex)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs hover:bg-app-hover transition-colors flex items-center justify-between gap-2 ${
                        bm.level > 0 ? 'pl-5 text-app-sec' : 'font-semibold text-app-text'
                      }`}
                    >
                      <span className="truncate">{bm.title}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-app-card border border-app-border text-indigo-600 shrink-0">
                        P.{bm.pageIndex + 1}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </>
          )}

          {panel === 'comments' && (
            <>
              <div className="px-3 py-2.5 border-b border-app-border">
                <span className="text-xs font-bold text-app-text">Hilo de Comentarios y Marcas</span>
              </div>
              <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
                {tab.objects.filter((o) => ['sticky-note', 'callout', 'highlight', 'stamp'].includes(o.kind)).length ===
                0 ? (
                  <p className="text-xs text-app-muted p-2">
                    Añade notas adhesivas, resaltados o sellos desde la pestaña Comentar para colaborar.
                  </p>
                ) : (
                  tab.objects
                    .filter((o) => ['sticky-note', 'callout', 'highlight', 'stamp'].includes(o.kind))
                    .map((c) => (
                      <div
                        key={c.id}
                        onClick={() => onJumpToPage(c.pageIndex)}
                        className="p-2.5 rounded-xl bg-app-card border border-app-border space-y-1.5 cursor-pointer hover:border-app-borderstrong"
                      >
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-bold text-indigo-600 uppercase">{c.kind}</span>
                          <span className="font-mono text-app-muted">Pág. {c.pageIndex + 1}</span>
                        </div>
                        <p className="text-xs text-app-text">{c.text || c.stampPreset || 'Marca visual'}</p>

                        <select
                          value={c.status || 'open'}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            onUpdateObject(c.id, {
                              status: e.target.value as PdfOverlayObject['status'],
                            })
                          }
                          className="text-[10px] bg-app-panel border border-app-border rounded px-1.5 py-0.5 text-app-sec"
                        >
                          <option value="open">Estado: Abierto</option>
                          <option value="accepted">Aceptado</option>
                          <option value="rejected">Rechazado</option>
                          <option value="resolved">Resuelto</option>
                        </select>

                        {(c.replies || []).map((rep) => (
                          <div key={rep.id} className="pl-2 border-l-2 border-indigo-500/50 text-[11px] text-app-sec">
                            <span className="font-semibold text-app-text">{rep.author}: </span>
                            {rep.text}
                          </div>
                        ))}

                        <div className="flex items-center gap-1 pt-1" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            value={replyDrafts[c.id] || ''}
                            onChange={(e) => setReplyDrafts((p) => ({ ...p, [c.id]: e.target.value }))}
                            placeholder="Responder..."
                            className="flex-1 bg-app-panel border border-app-border rounded px-2 py-1 text-[11px] text-app-text focus:outline-none focus:border-indigo-500"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const txt = (replyDrafts[c.id] || '').trim();
                              if (!txt) return;
                              onAddCommentReply(c.id, txt);
                              setReplyDrafts((p) => ({ ...p, [c.id]: '' }));
                            }}
                            className="p-1 rounded bg-indigo-600 text-white hover:bg-indigo-500"
                          >
                            <Send className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))
                )}
              </div>
            </>
          )}

          {panel === 'layers' && (
            <>
              <div className="px-3 py-2.5 border-b border-app-border">
                <span className="text-xs font-bold text-app-text">Capas OCG & Línea Temporal</span>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-4">
                <div>
                  <h4 className="text-[10px] font-bold uppercase tracking-wider text-app-muted mb-2">
                    Capas de Objetos
                  </h4>
                  {uniqueLayers.length === 0 ? (
                    <p className="text-xs text-app-muted">Sin capas de objetos activas aún.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {uniqueLayers.map((ln) => {
                        const layerObjs = tab.objects.filter((o) => (o.layerName || 'General') === ln);
                        const allVisible = layerObjs.every((o) => o.visible !== false);
                        return (
                          <div
                            key={ln}
                            className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-app-card border border-app-border text-xs"
                          >
                            <span className="text-app-text font-medium">{ln}</span>
                            <button
                              type="button"
                              onClick={() => onToggleLayerVisibility(ln)}
                              className="text-app-sec hover:text-app-text"
                            >
                              {allVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-rose-500" />}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-[10px] font-bold uppercase tracking-wider text-app-muted mb-2 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Historial Time-Travel
                  </h4>
                  <div className="space-y-1">
                    {tab.history.map((snap, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => onRestoreHistoryIndex(idx)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] flex items-center justify-between ${
                          idx === tab.historyIndex
                            ? 'bg-indigo-600 text-white font-semibold'
                            : 'bg-app-card text-app-sec hover:bg-app-hover'
                        }`}
                      >
                        <span className="truncate">{snap.label}</span>
                        <span className="text-[9px] font-mono opacity-75">{snap.timestamp}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
      </aside>
    </>
  );
};
