import { useCallback } from 'react';
import { askConfirm } from '../components/dialogs';
import {
  exportAllPagesAsImagesZip,
  exportTabToHtml,
  exportTabToMarkdown,
  exportTabToWordDocx,
  exportTablesToExcelXlsx,
  triggerBlobDownload,
} from '../services/conversionAndOcr';
import {
  type PdfPasswordProtectionConfig,
  encryptAes256VaultBytes,
  encryptStandardPasswordPdf,
  generateSelfDecryptingHtmlCapsule,
} from '../services/encryptionEngine';
import { type CompileOptions, compileFinalPdf } from '../services/pdfEngine';
import { redactTabContent } from '../services/redaction';
import type { DocumentTab, ExtractedTable } from '../types/pdf';
import type { RunSafely } from './useToast';

/**
 * PDF final con ediciones y censuras. Si en alguna página el texto original no se puede
 * borrar del todo, lo avisa y ofrece convertirla en imagen.
 */
export async function compileForOutput(tab: DocumentTab, opts: CompileOptions = {}): Promise<Uint8Array> {
  const result = await compileFinalPdf(tab, opts);
  if (result.unresolvedPages.length === 0) return result.bytes;
  const list = result.unresolvedPages.map((p) => p + 1).join(', ');
  const convert = await askConfirm({
    title: 'Queda contenido oculto',
    message:
      `En la página ${list}, lo que has cambiado seguiría dentro del PDF, debajo de lo nuevo.\n\n` +
      'Si conviertes la página en imagen se elimina de verdad, pero su texto dejará de poder seleccionarse.',
    confirmLabel: 'Convertir en imagen',
    cancelLabel: 'Exportar tal cual',
  });
  if (!convert) return result.bytes;
  return (await compileFinalPdf(tab, { ...opts, rasterizePages: result.unresolvedPages })).bytes;
}

interface ExportDeps {
  activeTab: DocumentTab | null;
  waitForText: (tab: DocumentTab) => Promise<DocumentTab | null>;
  showToast: (text: string) => void;
  runSafely: RunSafely;
}

/** Descargas del documento en todos sus formatos. */
export function useExports({ activeTab, waitForText, showToast, runSafely }: ExportDeps) {
  const exportAs = useCallback(
    (opened: DocumentTab, format: 'word' | 'excel' | 'images' | 'markdown' | 'html') =>
    runSafely(async () => {
      const tab = format === 'images' ? opened : await waitForText(opened);
      if (!tab) return;
      const baseName = tab.name.replace(/\.pdf$/i, '');
      const safeTab = redactTabContent(tab);
      switch (format) {
        case 'word':
          showToast('Generando documento Microsoft Word (.docx)...');
          triggerBlobDownload(await exportTabToWordDocx(safeTab), `${baseName}.docx`);
          showToast('Exportado con éxito a Word (.docx)');
          break;
        case 'excel':
          triggerBlobDownload(await exportTablesToExcelXlsx(safeTab), `${baseName}.xlsx`);
          showToast('Tablas y contenido exportados a Excel (.xlsx)');
          break;
        case 'images':
          showToast('Convirtiendo páginas a imágenes PNG (.zip)...');
          triggerBlobDownload(
            await exportAllPagesAsImagesZip((await compileFinalPdf(tab)).bytes, baseName),
            `${baseName}_imagenes.zip`
          );
          showToast('Archivo ZIP de imágenes descargado.');
          break;
        case 'markdown':
          triggerBlobDownload(
            new Blob([exportTabToMarkdown(safeTab)], { type: 'text/markdown;charset=utf-8' }),
            `${baseName}.md`
          );
          showToast('Exportado a Markdown (.md)');
          break;
        case 'html':
          triggerBlobDownload(
            new Blob([exportTabToHtml(safeTab)], { type: 'text/html;charset=utf-8' }),
            `${baseName}.html`
          );
          showToast('Exportado a HTML (.html)');
          break;
      }
    }, 'No se pudo exportar.'),
    [runSafely, showToast, waitForText]
  );

  const handleExportPdf = async (opts?: CompileOptions) => {
    if (!activeTab) return null;
    let downloaded: { name: string; bytes: Uint8Array } | null = null;
    await runSafely(async () => {
      showToast('Compilando PDF final con ediciones y seguridad...');
      const compiled = await compileForOutput(activeTab, opts);
      const suffix = opts?.sanitizeMetadata ? '_sanitizado' : opts?.flattenForms ? '_aplanado' : '_editado';
      const outName = `${activeTab.name.replace(/\.pdf$/i, '')}${suffix}.pdf`;
      triggerBlobDownload(new Blob([new Uint8Array(compiled)], { type: 'application/pdf' }), outName);
      downloaded = { name: outName, bytes: compiled };
      showToast(
        activeTab.isProtected ? `Exportado sin contraseña: ${outName}` : `PDF exportado: ${outName}`
      );
    }, 'No se pudo exportar el PDF.');
    return downloaded;
  };

  const handleConfirmPasswordEncrypt = async (cfg: PdfPasswordProtectionConfig) => {
    if (!activeTab) return;
    const compiled = await compileForOutput(activeTab);
    const baseName = activeTab.name.replace(/\.pdf$/i, '');

    if (cfg.mode === 'standard-pdf') {
      const encryptedPdf = await encryptStandardPasswordPdf(compiled, cfg);
      triggerBlobDownload(
        new Blob([new Uint8Array(encryptedPdf)], { type: 'application/pdf' }),
        `${baseName}_protegido.pdf`
      );
      showToast('PDF estándar protegido con contraseña exportado (.pdf)');
      return;
    }

    if (cfg.mode === 'aes256-vault') {
      const vault = await encryptAes256VaultBytes(compiled, cfg.userPassword);
      triggerBlobDownload(
        new Blob([new Uint8Array(vault)], { type: 'application/octet-stream' }),
        `${baseName}.pdf.aes256`
      );
      showToast('Copia cifrada guardada (.pdf.aes256)');
      return;
    }

    const htmlCapsule = await generateSelfDecryptingHtmlCapsule(compiled, cfg.userPassword, `${baseName}.pdf`);
    triggerBlobDownload(
      new Blob([htmlCapsule], { type: 'text/html;charset=utf-8' }),
      `${baseName}_capsula_AES256.html`
    );
    showToast('Archivo protegido (.html) descargado.');
  };

  const exportTables = (tables?: ExtractedTable[]) =>
    runSafely(async () => {
      if (!activeTab) return;
      const safeTab = redactTabContent({ ...activeTab, extractedTables: tables ?? activeTab.extractedTables });
      triggerBlobDownload(await exportTablesToExcelXlsx(safeTab), `${activeTab.name.replace(/\.pdf$/i, '')}_tablas.xlsx`);
      showToast('Exportado a Excel (.xlsx)');
    }, 'No se pudieron exportar las tablas.');

  return { exportAs, handleExportPdf, handleConfirmPasswordEncrypt, exportTables };
}
