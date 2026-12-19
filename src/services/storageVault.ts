import { DocumentTab } from '../types/pdf';

const DB_NAME = 'wicer_pdf_vault';
const DB_VERSION = 1;
const STORE_TABS = 'workspace_tabs';
const STORE_META = 'workspace_meta';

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
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export interface VaultSummaryInfo {
  savedTabCount: number;
  totalBytes: number;
  lastSavedAt: string | null;
}

export async function saveWorkspaceToIndexedDb(tabs: DocumentTab[], activeTabId: string): Promise<VaultSummaryInfo> {
  const db = await openVaultDb();
  const nowIso = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_TABS, STORE_META], 'readwrite');
    const tabStore = tx.objectStore(STORE_TABS);
    const metaStore = tx.objectStore(STORE_META);

    tabStore.clear();
    let totalBytes = 0;
    for (const tab of tabs) {
      totalBytes += tab.pdfBytes.byteLength;
      // Store compact history (latest 8 snapshots) to keep IndexedDB nimble
      const compactTab: DocumentTab = {
        ...tab,
        history: tab.history.slice(-8),
        historyIndex: Math.min(tab.historyIndex, Math.max(0, Math.min(7, tab.history.length - 1))),
      };
      tabStore.put(compactTab);
    }

    metaStore.put({
      key: 'session',
      activeTabId,
      lastSavedAt: nowIso,
      totalBytes,
      savedTabCount: tabs.length,
    });

    tx.oncomplete = () => {
      db.close();
      resolve({
        savedTabCount: tabs.length,
        totalBytes,
        lastSavedAt: nowIso,
      });
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function loadWorkspaceFromIndexedDb(): Promise<{
  tabs: DocumentTab[];
  activeTabId: string;
  lastSavedAt: string | null;
} | null> {
  try {
    const db = await openVaultDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_TABS, STORE_META], 'readonly');
      const tabStore = tx.objectStore(STORE_TABS);
      const metaStore = tx.objectStore(STORE_META);

      const tabsReq = tabStore.getAll();
      const metaReq = metaStore.get('session');

      tx.oncomplete = () => {
        db.close();
        const rawTabs = (tabsReq.result || []) as DocumentTab[];
        if (rawTabs.length === 0) {
          resolve(null);
          return;
        }
        // Rehydrate Uint8Array cleanly in case structured clone returned ArrayBuffer/Uint8Array view
        const hydrated = rawTabs.map((t) => ({
          ...t,
          pdfBytes: new Uint8Array(t.pdfBytes),
        }));
        const meta = metaReq.result as { activeTabId?: string; lastSavedAt?: string } | undefined;
        resolve({
          tabs: hydrated,
          activeTabId: meta?.activeTabId || hydrated[0].id,
          lastSavedAt: meta?.lastSavedAt || null,
        });
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    return null;
  }
}

export async function clearWorkspaceIndexedDb(): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_TABS, STORE_META], 'readwrite');
    tx.objectStore(STORE_TABS).clear();
    tx.objectStore(STORE_META).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
