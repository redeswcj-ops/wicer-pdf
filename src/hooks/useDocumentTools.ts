import { autoDetectFlatFormFields } from '../services/pdfEngine';
import { anonymize, approve, numberCaseFile } from '../services/macros';
import { piiDetectionsToRedactionObjects, scanDocumentForPii } from '../services/securityAndPii';
import { addObjects, applyRedactions } from '../services/tabEdits';
import type { DocumentTab, NativeTextBlock } from '../types/pdf';
import type { Workspace } from './useWorkspace';

const findPersonalData = (blocks: NativeTextBlock[]) =>
  scanDocumentForPii(blocks, ['NIF/DNI', 'IBAN', 'TARJETA', 'EMAIL', 'TELEFONO']);

interface DocumentToolsDeps {
  workspace: Workspace;
  waitForText: (tab: DocumentTab) => Promise<DocumentTab | null>;
  jumpToPage: (pageIndex: number) => void;
  openSecurityPanel: () => void;
  showToast: (text: string) => void;
}

/** Herramientas que actúan sobre todo el documento: datos personales, censura, campos y acciones de un toque. */
export function useDocumentTools({ workspace, waitForText, jumpToPage, openSecurityPanel, showToast }: DocumentToolsDeps) {
  const { activeTab, activeTabRef, updateActiveTab } = workspace;

  /** El documento con todo su texto, o null si mientras tanto se ha pasado a otro. */
  const readActiveTab = async () => {
    const full = activeTab && (await waitForText(activeTab));
    return full && activeTabRef.current?.id === full.id ? full : null;
  };

  const markPersonalData = async () => {
    const full = await readActiveTab();
    if (!full) return;
    const detections = findPersonalData(full.nativeTextBlocks);
    if (detections.length === 0) {
      showToast('No se han encontrado datos personales.');
      return;
    }
    const marks = piiDetectionsToRedactionObjects(detections, false);
    updateActiveTab(addObjects(...marks), `Marcar ${marks.length} datos personales`);
    openSecurityPanel();
    showToast(`${marks.length} datos personales marcados para censurar.`);
  };

  const applyAllRedactions = () => {
    if (!activeTab) return;
    if (!activeTab.objects.some((o) => o.kind === 'redaction')) {
      showToast('Marca primero las zonas que quieres censurar.');
      return;
    }
    updateActiveTab(applyRedactions, 'Aplicar censura permanente');
    showToast('Censura aplicada. El contenido se borrará del todo al exportar.');
  };

  const detectFormFields = async () => {
    const full = await readActiveTab();
    if (!full) return;
    const fields = autoDetectFlatFormFields(full.nativeTextBlocks);
    if (fields.length === 0) {
      showToast('No se han encontrado campos en este documento.');
      return;
    }
    updateActiveTab(addObjects(...fields), `Detectar ${fields.length} campos`);
    showToast(`${fields.length} campos añadidos.`);
  };

  const runMacro = async (id: string) => {
    if (!activeTab) return;
    if (id === 'gdpr-shield') {
      const full = await readActiveTab();
      if (!full) return;
      const marks = piiDetectionsToRedactionObjects(findPersonalData(full.nativeTextBlocks), true);
      updateActiveTab(anonymize(marks), 'Macro: Blindaje Integral RGPD');
      showToast(`Listo: ${marks.length} datos personales censurados, marca de agua añadida y datos internos borrados.`);
    } else if (id === 'legal-court-bundle') {
      updateActiveTab(numberCaseFile, 'Expediente numerado');
      showToast('Listo: páginas numeradas y pie añadido.');
    } else if (id === 'executive-approval') {
      updateActiveTab(approve, 'Macro: Cierre Ejecutivo');
      jumpToPage(0);
      showToast('Listo: sello de aprobado en la portada y pie confidencial.');
    }
  };

  return { markPersonalData, applyAllRedactions, detectFormFields, runMacro };
}
