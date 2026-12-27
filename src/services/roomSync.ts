/** Cambios en una lista de elementos con id: solo viaja lo que ha cambiado. */
export interface ItemChanges<T> {
  upsert: T[];
  remove: string[];
}

type Item = { id: string };

export function diffItems<T extends Item>(before: readonly T[], after: readonly T[]): ItemChanges<T> {
  if (before === after) return { upsert: [], remove: [] };
  const old = new Map(before.map((item) => [item.id, item]));
  const upsert = after.filter((item) => old.get(item.id) !== item);
  for (const item of after) old.delete(item.id);
  return { upsert, remove: [...old.keys()] };
}

export const isEmptyChange = <T>(c: ItemChanges<T>) => c.upsert.length === 0 && c.remove.length === 0;

export function applyItems<T extends Item>(items: T[], change: ItemChanges<T>): T[] {
  if (isEmptyChange(change)) return items;
  const incoming = new Map(change.upsert.map((item) => [item.id, item]));
  const removed = new Set(change.remove);
  const kept = items.filter((item) => !removed.has(item.id)).map((item) => {
    const next = incoming.get(item.id);
    incoming.delete(item.id);
    return next ?? item;
  });
  return [...kept, ...incoming.values()];
}
