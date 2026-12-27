import { DocumentTab, HistorySnapshot } from '../types/pdf';

const MAX_STEPS = 25;
/** Tope de memoria para las versiones del PDF que conserva Deshacer. */
const MAX_HISTORY_BYTES = 300 * 1024 * 1024;

const nowLabel = () => new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

export function snapshotOf(tab: DocumentTab, label: string): HistorySnapshot {
  return {
    label,
    timestamp: nowLabel(),
    objects: tab.objects,
    nativeTextBlocks: tab.nativeTextBlocks,
    watermark: tab.watermark,
    headerFooter: tab.headerFooter,
    bates: tab.bates,
    pdfBytes: tab.pdfBytes,
    pageCount: tab.pageCount,
    bookmarks: tab.bookmarks,
    extractedTables: tab.extractedTables,
  };
}

/** ¿Hay cambios posteriores a la instantánea actual (p. ej. texto escrito sin etiqueta)? */
function isDirty(tab: DocumentTab): boolean {
  const cur = tab.history[tab.historyIndex];
  if (!cur) return false;
  return (
    cur.objects !== tab.objects ||
    cur.nativeTextBlocks !== tab.nativeTextBlocks ||
    cur.watermark !== tab.watermark ||
    cur.headerFooter !== tab.headerFooter ||
    cur.bates !== tab.bates ||
    cur.pdfBytes !== tab.pdfBytes ||
    cur.bookmarks !== tab.bookmarks ||
    cur.extractedTables !== tab.extractedTables
  );
}

function distinctBytes(snaps: HistorySnapshot[]): number {
  const seen = new Set<Uint8Array>();
  let total = 0;
  for (const s of snaps) {
    if (!seen.has(s.pdfBytes)) {
      seen.add(s.pdfBytes);
      total += s.pdfBytes.byteLength;
    }
  }
  return total;
}

/** Recorta por el principio sin descolocar el índice; siempre conserva la instantánea actual. */
export function trimHistory(
  history: HistorySnapshot[],
  index: number,
  maxSteps = MAX_STEPS,
  maxBytes = MAX_HISTORY_BYTES
): { history: HistorySnapshot[]; historyIndex: number } {
  let start = Math.min(index, Math.max(0, history.length - maxSteps));
  let end = Math.min(history.length, start + maxSteps);
  while (start < index && distinctBytes(history.slice(start, end)) > maxBytes) start++;
  while (end - 1 > index && distinctBytes(history.slice(start, end)) > maxBytes) end--;
  return { history: history.slice(start, end), historyIndex: index - start };
}

function withPendingEdits(tab: DocumentTab): DocumentTab {
  if (!isDirty(tab)) return tab;
  const kept = tab.history.slice(0, tab.historyIndex + 1);
  return { ...tab, history: [...kept, snapshotOf(tab, 'Edición')], historyIndex: kept.length };
}

/** Registra `updated` como paso nuevo; lo que estuviera sin registrar en `before` queda como paso propio. */
export function pushHistory(before: DocumentTab, updated: DocumentTab, label: string): DocumentTab {
  const base = withPendingEdits(before);
  const kept = base.history.slice(0, base.historyIndex + 1);
  return { ...updated, ...trimHistory([...kept, snapshotOf(updated, label)], kept.length) };
}

function restore(tab: DocumentTab, index: number): DocumentTab {
  const s = tab.history[index];
  return {
    ...tab,
    objects: s.objects,
    nativeTextBlocks: s.nativeTextBlocks,
    watermark: s.watermark,
    headerFooter: s.headerFooter,
    bates: s.bates,
    pdfBytes: s.pdfBytes,
    pageCount: s.pageCount,
    bookmarks: s.bookmarks,
    extractedTables: s.extractedTables,
    currentPage: Math.max(0, Math.min(tab.currentPage, s.pageCount - 1)),
    historyIndex: index,
  };
}

/** Vuelve a un paso concreto del historial, con sus páginas incluidas. */
export function goToStep(input: DocumentTab, index: number): { tab: DocumentTab; label: string } | null {
  if (!input.history[index]) return null;
  const tab = index < input.historyIndex ? withPendingEdits(input) : input;
  return { tab: restore(tab, index), label: tab.history[index].label };
}

export function undoTab(input: DocumentTab): { tab: DocumentTab; label: string } | null {
  const tab = withPendingEdits(input);
  if (tab.historyIndex <= 0) return null;
  return { tab: restore(tab, tab.historyIndex - 1), label: tab.history[tab.historyIndex].label };
}

export function redoTab(tab: DocumentTab): { tab: DocumentTab; label: string } | null {
  if (isDirty(tab) || tab.historyIndex >= tab.history.length - 1) return null;
  return { tab: restore(tab, tab.historyIndex + 1), label: tab.history[tab.historyIndex + 1].label };
}
