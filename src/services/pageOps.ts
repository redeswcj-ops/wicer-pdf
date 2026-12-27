import { DocumentTab, NativeTextBlock, NormalizedPoint, QuarterTurn } from '../types/pdf';

/**
 * Recolocación de todo lo que el usuario ha añadido (textos, objetos, marcadores y tablas)
 * cuando cambian las páginas. Funciones puras: no tocan el PDF.
 */
export type PageContent = Pick<DocumentTab, 'nativeTextBlocks' | 'objects' | 'bookmarks' | 'extractedTables'>;

export interface NormRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const tableTitle = (title: string, pageIndex: number) =>
  title.replace(/^(Tabla Página )\d+/, `$1${pageIndex + 1}`);

/** `mapPage` devuelve el nuevo índice de cada página antigua, o null si desaparece. */
export function relocatePages<T extends PageContent>(tab: T, mapPage: (oldIndex: number) => number | null): T {
  const move = <I extends { pageIndex: number }>(items: I[]): I[] =>
    items.flatMap((it) => {
      const to = mapPage(it.pageIndex);
      if (to === null) return [];
      return [to === it.pageIndex ? it : { ...it, pageIndex: to }];
    });

  return {
    ...tab,
    nativeTextBlocks: move(tab.nativeTextBlocks),
    objects: move(tab.objects).map((o) =>
      o.targetPage === undefined ? o : { ...o, targetPage: mapPage(o.targetPage) ?? undefined }
    ),
    bookmarks: move(tab.bookmarks),
    extractedTables: move(tab.extractedTables).map((t) => ({ ...t, title: tableTitle(t.title, t.pageIndex) })),
  };
}

export function mapAfterDelete(deleted: number[]): (p: number) => number | null {
  const gone = new Set(deleted);
  const sorted = [...gone].sort((a, b) => a - b);
  return (p) => (gone.has(p) ? null : p - sorted.filter((d) => d < p).length);
}

export function mapAfterReorder(newOrder: number[]): (p: number) => number | null {
  const pos = new Map(newOrder.map((oldIdx, newIdx) => [oldIdx, newIdx]));
  return (p) => pos.get(p) ?? null;
}

export function mapAfterInsert(at: number, count: number): (p: number) => number {
  return (p) => (p >= at ? p + count : p);
}

let insertSerial = 0;

/** Añade el contenido detectado en páginas nuevas, con identificadores que no chocan con los existentes. */
export function addPageContent<T extends PageContent>(tab: T, added: PageContent): T {
  const tag = `n${Date.now().toString(36)}${insertSerial++}`;
  const relabel = <I extends { id: string }>(items: I[]) => items.map((i) => ({ ...i, id: `${i.id}-${tag}` }));
  const byPage = <I extends { pageIndex: number }>(items: I[]) =>
    items.map((v, i) => ({ v, i })).sort((a, b) => a.v.pageIndex - b.v.pageIndex || a.i - b.i).map((e) => e.v);
  return {
    ...tab,
    nativeTextBlocks: byPage([...tab.nativeTextBlocks, ...relabel(added.nativeTextBlocks)]),
    objects: [...tab.objects, ...relabel(added.objects)],
    bookmarks: byPage([...tab.bookmarks, ...relabel(added.bookmarks)]),
    extractedTables: byPage([
      ...tab.extractedTables,
      ...relabel(added.extractedTables).map((t) => ({ ...t, blockIds: t.blockIds?.map((id) => `${id}-${tag}`) })),
    ]),
  };
}

type Delta = 90 | -90 | 180;

function rotatePoint(p: NormalizedPoint, turn: number): NormalizedPoint {
  if (turn === 90) return { ...p, x: 1 - p.y, y: p.x };
  if (turn === 180) return { ...p, x: 1 - p.x, y: 1 - p.y };
  return { ...p, x: p.y, y: 1 - p.x };
}

/** Gira una caja normalizada `turn` grados en sentido horario junto con su página. */
export function rotateRect(r: NormRect, turn: number): NormRect {
  if (turn === 0) return r;
  if (turn === 90) return { x: 1 - r.y - r.height, y: r.x, width: r.height, height: r.width };
  if (turn === 180) return { x: 1 - r.x - r.width, y: 1 - r.y - r.height, width: r.width, height: r.height };
  return { x: r.y, y: 1 - r.x - r.width, width: r.height, height: r.width };
}

export function rotatePageContent<T extends PageContent>(tab: T, pages: number[], delta: Delta): T {
  const set = new Set(pages);
  const turn = (delta + 360) % 360;
  const spin = <I extends NormRect & { rotation?: QuarterTurn }>(it: I): I => ({
    ...it,
    ...rotateRect(it, turn),
    rotation: (((it.rotation ?? 0) + turn) % 360) as QuarterTurn,
  });
  return {
    ...tab,
    nativeTextBlocks: tab.nativeTextBlocks.map((b) => (set.has(b.pageIndex) ? spin(b) : b)),
    objects: tab.objects.map((o) =>
      set.has(o.pageIndex) ? { ...spin(o), points: o.points?.map((p) => rotatePoint(p, turn)) } : o
    ),
  };
}

export function cropPageContent<T extends PageContent>(tab: T, page: number, rect: NormRect): T {
  const pt = <P extends { x: number; y: number }>(p: P): P => ({
    ...p,
    x: (p.x - rect.x) / rect.width,
    y: (p.y - rect.y) / rect.height,
  });
  const box = <I extends NormRect>(it: I): I => ({
    ...pt(it),
    width: it.width / rect.width,
    height: it.height / rect.height,
  });
  // Solo se descartan textos originales que ya no se ven. Lo editado o censurado se conserva:
  // el contenido recortado sigue dentro del PDF y al exportar hay que poder borrarlo.
  const gone = (b: NativeTextBlock) =>
    !b.isModified && !b.isDeleted && (b.x >= 1 || b.y >= 1 || b.x + b.width <= 0 || b.y + b.height <= 0);
  return {
    ...tab,
    nativeTextBlocks: tab.nativeTextBlocks.flatMap((b) => {
      if (b.pageIndex !== page) return [b];
      const moved = box(b);
      return gone(moved) ? [] : [moved];
    }),
    objects: tab.objects.map((o) => (o.pageIndex === page ? { ...box(o), points: o.points?.map(pt) } : o)),
  };
}
