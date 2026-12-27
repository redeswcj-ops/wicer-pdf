import React, { useState } from 'react';
import type { OpenNewTab } from '../hooks/useOpenDocuments';
import type { RunSafely } from '../hooks/useToast';
import { createPdfFromImages } from '../services/conversionAndOcr';
import { isImageFile } from '../services/images';

/** Toda la ventana de la app: acepta archivos arrastrados en cualquier punto. */
export const DropZone: React.FC<{ openNewTab: OpenNewTab; runSafely: RunSafely; children: React.ReactNode }> = ({
  openNewTab,
  runSafely,
  children,
}) => {
  const [isDragging, setIsDragging] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setIsDragging(false);
        const files = Array.from(e.dataTransfer.files);
        const docFiles = files.filter(
          (f) =>
            f.type === 'application/pdf' ||
            f.name.toLowerCase().endsWith('.pdf') ||
            f.name.toLowerCase().endsWith('.aes256')
        );
        const imgFiles = files.filter((f) => isImageFile(f));
        for (const pf of docFiles) {
          const buf = new Uint8Array(await pf.arrayBuffer());
          await openNewTab(pf.name, buf);
        }
        if (imgFiles.length > 0) {
          await runSafely(
            async () => openNewTab('Imagenes_Convertidas.pdf', await createPdfFromImages(imgFiles)),
            'No se pudieron convertir las imágenes.'
          );
        }
      }}
      className="fixed inset-0 h-[100dvh] w-screen flex flex-col bg-app-canvas text-app-text overflow-hidden"
    >
      {children}

      {isDragging && (
        <div className="fixed inset-0 z-50 p-4 bg-app-canvas/80 backdrop-blur-sm pointer-events-none">
          <div className="w-full h-full rounded-2xl border-2 border-dashed border-app-accent flex flex-col items-center justify-center text-center">
            <p className="text-2xl font-semibold tracking-tight">Suelta aquí tus archivos</p>
            <p className="mt-1 text-base text-app-sec">PDF, imágenes o archivos protegidos .aes256</p>
          </div>
        </div>
      )}
    </div>
  );
};
