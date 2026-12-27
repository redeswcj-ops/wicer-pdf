import type { EditorState } from '../hooks/useEditorState';
import type { useRecentDocs } from '../hooks/useRecentDocs';
import type { UiTheme } from '../types/pdf';

interface CommandDeps {
  hasDocument: boolean;
  editor: EditorState;
  recent: ReturnType<typeof useRecentDocs>;
  goHome: () => void;
  setTheme: (theme: UiTheme) => void;
  markPersonalData: () => Promise<void>;
  showToast: (text: string) => void;
}

/** Lista del buscador de acciones (Ctrl + K). */
export function buildCommands({ hasDocument, editor, recent, goHome, setTheme, markPersonalData, showToast }: CommandDeps) {
  const { setEncryptModalOpen, setRightPanel, setRibbonTab, setActiveTool, setActiveModal } = editor;
  return [
    {
      id: 'go-home',
      label: 'Ir al inicio',
      category: 'Navegación',
      run: () => goHome(),
    },
    {
      id: 'theme-light',
      label: 'Usar tema claro',
      category: 'Tema',
      run: () => setTheme('light'),
    },
    {
      id: 'theme-auto',
      label: 'Usar el tema del sistema',
      category: 'Tema',
      run: () => setTheme('auto'),
    },
    {
      id: 'theme-dark',
      label: 'Usar tema oscuro',
      category: 'Tema',
      run: () => setTheme('dark'),
    },
    {
      id: 'encrypt-aes',
      label: 'Proteger con contraseña',
      category: 'Proteger',
      run: () => {
        if (hasDocument) setEncryptModalOpen(true);
        else showToast('Abre un documento primero para cifrarlo.');
      },
    },
    {
      id: 'p2p-collab',
      label: 'Colaborar en directo',
      category: 'Colaboración',
      run: () => setRightPanel('collab'),
    },
    {
      id: 'edit-native',
      label: 'Editar el texto del PDF',
      category: 'Editar',
      run: () => {
        setRibbonTab('edit');
        setActiveTool('edit-native-text');
      },
    },
    {
      id: 'auto-pii',
      label: 'Buscar y marcar datos personales',
      category: 'Proteger',
      run: markPersonalData,
    },
    {
      id: 'esign',
      label: 'Firmar',
      category: 'Proteger',
      run: () => {
        if (hasDocument) setActiveModal('signature');
      },
    },
    {
      id: 'ocr',
      label: 'Reconocer el texto de un escaneo',
      category: 'Convertir',
      run: () => {
        if (hasDocument) setActiveModal('ocr');
      },
    },
    {
      id: 'diff',
      label: 'Comparar dos versiones',
      category: 'Medir',
      run: () => {
        if (hasDocument) setActiveModal('compare');
      },
    },
    {
      id: 'locked-recents',
      label: recent.keepLockedRecents
        ? 'No guardar archivos con contraseña en Recientes'
        : 'Guardar archivos con contraseña en Recientes',
      category: 'Ajustes',
      run: () => recent.changeKeepLockedRecents(!recent.keepLockedRecents),
    },
    {
      id: 'reset-vault',
      label: 'Borrar los documentos guardados en este dispositivo',
      category: 'Ajustes',
      run: recent.clearSaved,
    },
  ];
}
