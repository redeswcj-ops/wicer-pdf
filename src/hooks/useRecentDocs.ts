import { useCallback, useState } from 'react';
import type { RecentDocEntry } from '../types/pdf';
import {
  clearWorkspaceIndexedDb,
  keepsProtectedRecents,
  loadRecentDocuments,
  removeRecentDocumentEntry,
  saveRecentDocumentEntry,
  setKeepProtectedRecents,
} from '../services/storageVault';

export function useRecentDocs(showToast: (text: string) => void) {
  const [recentDocs, setRecentDocs] = useState<RecentDocEntry[]>([]);
  const [keepLockedRecents, setKeepLockedRecents] = useState(keepsProtectedRecents);

  /** Devuelve false si no cabe en el dispositivo. */
  const addRecent = useCallback(async (entry: RecentDocEntry) => {
    const saved = await saveRecentDocumentEntry(entry);
    setRecentDocs(await loadRecentDocuments());
    return saved;
  }, []);

  const removeRecent = async (name: string) => {
    await removeRecentDocumentEntry(name);
    setRecentDocs(await loadRecentDocuments());
  };

  const changeKeepLockedRecents = async (keep: boolean) => {
      setKeepLockedRecents(keep);
      await setKeepProtectedRecents(keep);
      setRecentDocs(await loadRecentDocuments());
      showToast(
        keep
          ? 'Los archivos con contraseña se guardarán en Recientes, siempre cifrados.'
          : 'Los archivos con contraseña ya no se guardan en Recientes.'
      );
  };

  const clearSaved = async () => {
    await clearWorkspaceIndexedDb();
    setRecentDocs([]);
    showToast('Documentos guardados borrados.');
  };

  return { recentDocs, setRecentDocs, keepLockedRecents, addRecent, removeRecent, changeKeepLockedRecents, clearSaved };
}
