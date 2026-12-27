import React, { useState } from 'react';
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
import { KIND_LABELS } from './ui';
import { askText } from './dialogs';
import { PageThumb } from './pages';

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
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const navItems: Array<{ id: LeftPanelId; icon: React.ReactNode; title: string; }> = [
    { id: 'thumbnails', icon: <FileStack className="w-4 h-4" />, title: 'Páginas' },
    { id: 'bookmarks', icon: <Bookmark className="w-4 h-4" />, title: 'Marcadores' },
    {
      id: 'comments',
      icon: <MessageSquare className="w-4 h-4" />,
      title: 'Comentarios',
    },
    { id: 'layers', icon: <Layers className="w-4 h-4" />, title: 'Capas e historial' },
  ];

  const uniqueLayers = Array.from(new Set(tab.objects.map((o) => o.layerName || 'General')));

  return (
    <>
      {panel !== 'none' && (
        <div
          onClick={() => setPanel('none')}
          className="fixed inset-0 bg-black/40 z-30 lg:hidden"
        />
      )}
      <aside
        className={`${
          panel === 'none' ? 'hidden' : 'flex flex-col md:left-0 fixed inset-x-0 bottom-0 z-40 h-[72dvh] rounded-t-2xl overflow-hidden shadow-2xl anim-sheet md:right-auto md:inset-y-0 md:h-full md:rounded-none lg:static lg:shadow-none lg:[animation:none] lg:z-auto'
        } bg-app-panel md:border-r border-app-border shrink-0 md:w-64`}
      >
      <div className="flex items-center gap-1 px-2 h-12 shrink-0 border-b border-app-border">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setPanel(item.id)}
            title={item.title}
            aria-label={item.title}
            aria-pressed={panel === item.id}
            className={`btn-icon ${panel === item.id ? '!bg-app-accentsoft !text-app-accent' : ''}`}
          >
            {item.icon}
          </button>
        ))}
        <button type="button" onClick={() => setPanel('none')} aria-label="Cerrar panel" title="Cerrar panel" className="btn-icon ml-auto">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Expanded Content Drawer */}
      {panel !== 'none' && (
        <div className="flex-1 min-h-0 flex flex-col">
          {panel === 'thumbnails' && (
            <>
              <div className="px-3 py-2.5 border-b border-app-border flex items-center justify-between">
                <span className="text-xs font-semibold text-app-text">Páginas ({tab.pageCount})</span>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-3">
                {Array.from({ length: tab.pageCount }).map((_, idx) => {
                  const isCurrent = tab.currentPage === idx;
                  return (
                    <div
                      key={idx}
                      onClick={() => onJumpToPage(idx)}
                      className={`group mx-auto w-full max-w-[11rem] p-2 rounded-xl border transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-app-accentsoft border-app-accent shadow-2xs'
                          : 'bg-app-card border-app-border hover:border-app-borderstrong'
                      }`}
                    >
                      <div className="relative aspect-[1/1.414] bg-white rounded-md overflow-hidden mb-1.5 shadow-xs border border-black/5">
                        <PageThumb pdfProxy={pdfProxy} pageIndex={idx} scale={0.24} />
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-app-text">Página {idx + 1}</span>
                        <div
                          className="flex items-center gap-0.5 opacity-75 group-hover:opacity-100 text-app-sec"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMovePage(idx, idx - 1)}
                            className="touch-area p-1.5 hover:bg-app-hover rounded disabled:opacity-25"
                            title="Subir página"
                            aria-label="Subir página"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === tab.pageCount - 1}
                            onClick={() => onMovePage(idx, idx + 1)}
                            className="touch-area p-1.5 hover:bg-app-hover rounded disabled:opacity-25"
                            title="Bajar página"
                            aria-label="Bajar página"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRotatePage(idx)}
                            className="touch-area p-1.5 hover:bg-app-hover rounded"
                            title="Rotar 90°"
                            aria-label="Rotar 90°"
                          >
                            <RotateCw className="w-3 h-3" />
                          </button>
                          {tab.pageCount > 1 && (
                            <button
                              type="button"
                              onClick={() => onDeletePage(idx)}
                              className="p-1 hover:bg-app-dangersoft text-app-danger rounded"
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
                <span className="text-xs font-semibold text-app-text">Marcadores</span>
                <button
                  type="button"
                  onClick={async () => {
                    const title = await askText({
                      title: 'Nuevo marcador',
                      label: 'Título',
                      defaultValue: `Página ${tab.currentPage + 1}`,
                      confirmLabel: 'Añadir',
                    });
                    if (title?.trim()) onAddBookmark(title.trim(), tab.currentPage);
                  }}
                  className="flex items-center gap-1 text-xs font-semibold text-app-accent hover:underline"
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
                      <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-app-card border border-app-border text-app-accent shrink-0">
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
                <span className="text-xs font-semibold text-app-text">Comentarios</span>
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
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-app-accent">{KIND_LABELS[c.kind] ?? 'Marca'}</span>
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
                          className="text-xs bg-app-panel border border-app-border rounded px-1.5 py-0.5 text-app-sec"
                        >
                          <option value="open">Estado: Abierto</option>
                          <option value="accepted">Aceptado</option>
                          <option value="rejected">Rechazado</option>
                          <option value="resolved">Resuelto</option>
                        </select>

                        {(c.replies || []).map((rep) => (
                          <div key={rep.id} className="pl-2 border-l-2 border-app-accent/50 text-xs text-app-sec">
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
                            className="flex-1 bg-app-panel border border-app-border rounded px-2 py-1 text-xs text-app-text focus:outline-none focus:border-app-accent"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const txt = (replyDrafts[c.id] || '').trim();
                              if (!txt) return;
                              onAddCommentReply(c.id, txt);
                              setReplyDrafts((p) => ({ ...p, [c.id]: '' }));
                            }}
                            className="p-1 rounded bg-app-accent text-white hover:bg-app-accenthover"
                            aria-label="Enviar respuesta"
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
                <span className="text-xs font-semibold text-app-text">Capas e historial</span>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-4">
                <div>
                  <h4 className="text-xs font-semibold text-app-muted mb-2">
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
                              {allVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-app-danger" />}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-app-muted mb-2 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Historial
                  </h4>
                  <div className="space-y-1">
                    {tab.history.map((snap, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => onRestoreHistoryIndex(idx)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between ${
                          idx === tab.historyIndex
                            ? 'bg-app-accent text-white font-semibold'
                            : 'bg-app-card text-app-sec hover:bg-app-hover'
                        }`}
                      >
                        <span className="truncate">{snap.label}</span>
                        <span className="text-xs font-mono opacity-75">{snap.timestamp}</span>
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
