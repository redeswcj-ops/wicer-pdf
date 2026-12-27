import React from 'react';
import type { EditorState } from '../hooks/useEditorState';
import type { DocumentTab, ToolId } from '../types/pdf';

const TOOL_HINTS: Partial<Record<ToolId, string>> = {
  'edit-native-text': 'Toca un texto para corregirlo.',
  'patch-text': 'Dibuja un recuadro sobre el dato que quieras reescribir.',
  'add-text': 'Toca donde quieras escribir.',
  'add-image': 'Toca donde quieras la imagen.',
  link: 'Toca donde quieras el enlace.',
  'sticky-note': 'Toca donde quieras la nota.',
  callout: 'Toca donde quieras el globo.',
  stamp: 'Toca donde quieras el sello.',
  'redact-area': 'Marca lo que quieras censurar y pulsa «Aplicar».',
  crop: 'Dibuja la zona que quieras conservar.',
  snapshot: 'Dibuja la zona que quieras guardar como imagen.',
  'measure-calibrate': 'Marca dos puntos cuya distancia real conozcas.',
  'measure-distance': 'Marca los dos extremos.',
  'measure-perimeter': 'Marca los puntos y haz doble clic para terminar.',
  'measure-area': 'Marca las esquinas y haz doble clic para terminar.',
};

/** Un solo aviso flotante guía la herramienta en curso. */
export const EditorNotice: React.FC<{ tab: DocumentTab; editor: EditorState }> = ({ tab, editor }) => {
  const { activeTool, setActiveTool, pendingSignatureUrl, setPendingSignatureUrl, setActiveModal } = editor;
  const toolHint = TOOL_HINTS[activeTool];
  const notice = pendingSignatureUrl
    ? {
        text: 'Toca la página donde quieras colocar la firma.',
        action: 'Cancelar',
        onAction: () => setPendingSignatureUrl(null),
      }
    : activeTool === 'edit-native-text' &&
        tab.currentPage < (tab.textPendingFrom ?? Infinity) &&
        !tab.nativeTextBlocks.some((b) => b.pageIndex === tab.currentPage)
      ? {
          text: 'Esta página es una imagen: primero hay que reconocer su texto.',
          action: 'Reconocer',
          onAction: () => setActiveModal('ocr'),
        }
      : toolHint
        ? { text: toolHint, action: 'Listo', onAction: () => setActiveTool('select') }
        : null;

  if (!notice) return null;

  return (
    <div
      role="status"
      className="floating anim-rise pointer-events-auto max-w-md rounded-xl pl-4 pr-1.5 py-1.5 flex items-center gap-2 text-sm"
    >
      <span className="py-1">{notice.text}</span>
      <button type="button" onClick={notice.onAction} className="btn !h-8 !px-2.5 text-app-accent hover:bg-app-hover">
        {notice.action}
      </button>
    </div>
  );
};
