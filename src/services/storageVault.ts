import { DocumentTab, HistorySnapshot, RecentDocEntry } from '../types/pdf';
import { isWicerAes256Vault } from './encryptionEngine';
import { snapshotOf, trimHistory } from './tabHistory';
import { looksEncrypted } from './unlockPdf';

const SAVED_STEPS = 8;
const SAVED_HISTORY_BYTES = 60 * 1024 * 1024;

const DB_NAME = 'wicer_pdf_vault';
const DB_VERSION = 2;
const STORE_TABS = 'workspace_tabs';
const STORE_META = 'workspace_meta';
const STORE_RECENTS = 'recent_documents';

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_TABS)) {
        db.createObjectStore(STORE_TABS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_RECENTS)) {
        db.createObjectStore(STORE_RECENTS, { keyPath: 'name' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Ejecuta `work` en una transacción y espera a que quede escrita del todo. */
async function inTransaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => (() => T) | void
): Promise<T> {
  const db = await openVaultDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result: (() => T) | void;
      tx.oncomplete = () => resolve(result ? result() : (undefined as T));
      tx.onerror = tx.onabort = () => reject(tx.error);
      try {
        result = work(tx);
      } catch (err) {
        tx.abort();
        reject(err);
      }
    });
  } finally {
    db.close();
  }
}

// ---------------------------------------------------------------------------
// Cada documento pertenece a una sola ventana mientras esté abierta: así dos
// ventanas nunca escriben encima del mismo guardado.
// ---------------------------------------------------------------------------

interface Claim {
  granted: Promise<boolean>;
  release: () => void;
}
const claims = new Map<string, Claim>();

function claimDocument(id: string): Promise<boolean> {
  const known = claims.get(id);
  if (known) return known.granted;
  if (typeof navigator === 'undefined' || !navigator.locks) return Promise.resolve(true);

  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const granted = new Promise<boolean>((resolve) => {
    // Al recargar, la página anterior puede tardar un instante en soltarlo.
    const wait = new AbortController();
    const timer = setTimeout(() => wait.abort(), 1000);
    navigator.locks
      .request(`wicer-doc-${id}`, { signal: wait.signal }, () => {
        clearTimeout(timer);
        resolve(true);
        return held;
      })
      .catch(() => {
        claims.delete(id);
        resolve(false);
      });
  });
  claims.set(id, { granted, release });
  return granted;
}

function releaseDocument(id: string) {
  claims.get(id)?.release();
  claims.delete(id);
}

// ---------------------------------------------------------------------------
// Autoguardado por documento
// ---------------------------------------------------------------------------

/** El PDF se guarda aparte y una sola vez: mover la vista o anotar no lo reescribe. */
type StoredTab = Omit<DocumentTab, 'pdfBytes' | 'history'> & {
  pdfBytes?: Uint8Array;
  pdfKey?: string;
  history: Array<Omit<HistorySnapshot, 'pdfBytes'> & { pdfBytes?: Uint8Array; pdfKey?: string }>;
};

/** Lo que esta ventana ya tiene escrito: última versión de cada pestaña y sus PDF. */
const written = new Map<string, { tab: DocumentTab | null; pdfs: Map<Uint8Array, string> }>();
let writtenActiveTab: string | null = null;
let queue: Promise<unknown> = Promise.resolve();
let pdfSerial = 0;

const pdfPrefix = (id: string) => `pdf:${id}:`;
const pdfRange = (id: string) => IDBKeyRange.bound(pdfPrefix(id), `${pdfPrefix(id)}\uffff`);

async function writeDocument(tab: DocumentTab): Promise<void> {
  const trimmed = trimHistory(tab.history, tab.historyIndex, SAVED_STEPS, SAVED_HISTORY_BYTES);
  const before = written.get(tab.id)?.pdfs ?? new Map<Uint8Array, string>();
  const pdfs = new Map<Uint8Array, string>();
  for (const bytes of [tab.pdfBytes, ...trimmed.history.map((h) => h.pdfBytes)]) {
    if (!pdfs.has(bytes)) {
      pdfs.set(bytes, before.get(bytes) ?? `${pdfPrefix(tab.id)}${Date.now().toString(36)}-${pdfSerial++}`);
    }
  }
  const record: StoredTab = {
    ...tab,
    pdfBytes: undefined,
    pdfKey: pdfs.get(tab.pdfBytes),
    historyIndex: trimmed.historyIndex,
    history: trimmed.history.map((h) => ({ ...h, pdfBytes: undefined, pdfKey: pdfs.get(h.pdfBytes) })),
  };

  await inTransaction([STORE_TABS, STORE_META], 'readwrite', (tx) => {
    const meta = tx.objectStore(STORE_META);
    for (const [bytes, key] of before) if (!pdfs.has(bytes)) meta.delete(key);
    for (const [bytes, key] of pdfs) if (!before.has(bytes)) meta.put({ key, bytes });
    tx.objectStore(STORE_TABS).put(record);
  });
  written.set(tab.id, { tab, pdfs });
}

async function deleteDocument(id: string): Promise<void> {
  await inTransaction([STORE_TABS, STORE_META], 'readwrite', (tx) => {
    tx.objectStore(STORE_TABS).delete(id);
    tx.objectStore(STORE_META).delete(pdfRange(id));
  });
  written.delete(id);
  releaseDocument(id);
}

async function saveChanges(allTabs: DocumentTab[], activeTabId: string): Promise<{ failed: string[] }> {
  // Un PDF abierto con contraseña nunca se escribe descifrado en el dispositivo.
  const tabs = allTabs.filter((t) => !t.isProtected);
  const open = new Set(tabs.map((t) => t.id));
  const failed: string[] = [];

  // Primero se borra lo cerrado en esta ventana: puede hacer sitio para lo demás.
  for (const id of [...written.keys()]) {
    if (!open.has(id)) await deleteDocument(id);
  }
  for (const tab of tabs) {
    if (written.get(tab.id)?.tab === tab) continue;
    try {
      await claimDocument(tab.id);
      await writeDocument(tab);
    } catch (err) {
      console.error(err);
      failed.push(tab.name);
    }
  }
  if (writtenActiveTab !== activeTabId) {
    await inTransaction([STORE_META], 'readwrite', (tx) => {
      tx.objectStore(STORE_META).put({ key: 'session', activeTabId });
    });
    writtenActiveTab = activeTabId;
  }
  return { failed };
}

/** Guarda solo lo que ha cambiado y dice qué documentos no han cabido. */
export function saveWorkspaceToIndexedDb(
  allTabs: DocumentTab[],
  activeTabId: string // can be 'home' or a tab id
): Promise<{ failed: string[] }> {
  const run = queue.then(() => saveChanges(allTabs, activeTabId));
  queue = run.catch(() => undefined);
  return run;
}

export async function loadWorkspaceFromIndexedDb(): Promise<{
  tabs: DocumentTab[];
  activeTabId: string;
} | null> {
  try {
    const { stored, session } = await inTransaction([STORE_TABS, STORE_META], 'readonly', (tx) => {
      const tabsReq = tx.objectStore(STORE_TABS).getAll();
      const metaReq = tx.objectStore(STORE_META).get('session');
      return () => ({
        stored: (tabsReq.result || []) as StoredTab[],
        session: metaReq.result as { activeTabId?: string } | undefined,
      });
    });

    const mine = await Promise.all(stored.map((t) => claimDocument(t.id)));
    const tabs: DocumentTab[] = [];
    for (const record of stored.filter((_, i) => mine[i])) {
      const tab = await readDocument(record);
      if (tab) tabs.push(tab);
    }
    return { tabs, activeTabId: session?.activeTabId || (tabs[0]?.id ?? 'home') };
  } catch {
    return null;
  }
}

async function readDocument(record: StoredTab): Promise<DocumentTab | null> {
  const { pdfKey, ...rest } = record;
  if (!pdfKey) {
    // Guardado por una versión anterior, con el PDF dentro: se reescribirá en el formato actual.
    const old = rest as DocumentTab;
    if (!old.pdfBytes) return null;
    written.set(old.id, { tab: null, pdfs: new Map() });
    return old.history?.length && old.history.every((h) => h.pdfBytes)
      ? old
      : { ...old, history: [snapshotOf(old, 'Documento recuperado')], historyIndex: 0 };
  }

  const rows = await inTransaction([STORE_META], 'readonly', (tx) => {
    const req = tx.objectStore(STORE_META).getAll(pdfRange(record.id));
    return () => req.result as Array<{ key: string; bytes: Uint8Array }>;
  });
  const byKey = new Map(rows.map((r) => [r.key, r.bytes]));
  const pdfBytes = byKey.get(pdfKey);
  if (!pdfBytes) return null;

  const history = record.history.map(({ pdfKey: key, ...h }) => ({ ...h, pdfBytes: byKey.get(key ?? '') }));
  const complete = history.length > 0 && history.every((h) => h.pdfBytes);
  const tab = { ...rest, pdfBytes, history: complete ? history : [] } as DocumentTab;
  if (!complete) {
    tab.history = [snapshotOf(tab, 'Documento recuperado')];
    tab.historyIndex = 0;
  }
  written.set(tab.id, { tab, pdfs: new Map(rows.map((r) => [r.bytes, r.key])) });
  return tab;
}

// ---------------------------------------------------------------------------
// Recientes
// ---------------------------------------------------------------------------

const MAX_RECENTS = 8;
const MAX_RECENT_BYTES = 200 * 1024 * 1024;
const KEEP_LOCKED_KEY = 'wicer_recent_protected';

/** Un archivo que sigue cifrado: se guarda tal cual llegó, nunca descifrado. */
export const isLockedFile = (bytes: Uint8Array) => isWicerAes256Vault(bytes) || looksEncrypted(bytes);

export const keepsProtectedRecents = () => localStorage.getItem(KEEP_LOCKED_KEY) !== 'no';

export async function setKeepProtectedRecents(keep: boolean): Promise<void> {
  localStorage.setItem(KEEP_LOCKED_KEY, keep ? 'yes' : 'no');
  if (keep) return;
  for (const entry of await loadRecentDocuments()) {
    if (isLockedFile(entry.pdfBytes)) await removeRecentDocumentEntry(entry.name);
  }
}

const newestFirst = (list: RecentDocEntry[]) => [...list].sort((a, b) => (b.openedAt ?? 0) - (a.openedAt ?? 0));

/** Devuelve false si no ha cabido. */
export async function saveRecentDocumentEntry(entry: RecentDocEntry): Promise<boolean> {
  if (!keepsProtectedRecents() && isLockedFile(entry.pdfBytes)) return true;
  try {
    await inTransaction([STORE_RECENTS], 'readwrite', (tx) => {
      const store = tx.objectStore(STORE_RECENTS);
      const all = store.getAll();
      all.onsuccess = () => {
        let bytes = entry.pdfBytes.byteLength;
        newestFirst((all.result as RecentDocEntry[]).filter((r) => r.name !== entry.name)).forEach((r, i) => {
          bytes += r.pdfBytes.byteLength;
          if (i >= MAX_RECENTS - 1 || bytes > MAX_RECENT_BYTES) store.delete(r.name);
        });
        store.put(entry);
      };
    });
    return true;
  } catch {
    return false;
  }
}

export async function loadRecentDocuments(): Promise<RecentDocEntry[]> {
  try {
    const list = await inTransaction([STORE_RECENTS], 'readonly', (tx) => {
      const req = tx.objectStore(STORE_RECENTS).getAll();
      return () => req.result as RecentDocEntry[];
    });
    return newestFirst(list).slice(0, MAX_RECENTS);
  } catch {
    return [];
  }
}

export async function removeRecentDocumentEntry(name: string): Promise<void> {
  try {
    await inTransaction([STORE_RECENTS], 'readwrite', (tx) => {
      tx.objectStore(STORE_RECENTS).delete(name);
    });
  } catch {
    // Seguirá en la lista: se puede volver a intentar
  }
}

export function clearWorkspaceIndexedDb(): Promise<void> {
  const run = queue.then(async () => {
    await inTransaction([STORE_TABS, STORE_META, STORE_RECENTS], 'readwrite', (tx) => {
      for (const store of [STORE_TABS, STORE_META, STORE_RECENTS]) tx.objectStore(store).clear();
    });
    written.clear();
    writtenActiveTab = null;
  });
  queue = run.catch(() => undefined);
  return run;
}
