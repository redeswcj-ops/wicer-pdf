import React, { type MutableRefObject, useImperativeHandle, useRef } from 'react';
import type { NormalizedPoint, PdfOverlayObject } from '../types/pdf';
import type { OpenNewTab } from '../hooks/useOpenDocuments';
import type { RunSafely } from '../hooks/useToast';
import { createPdfFromImages } from '../services/conversionAndOcr';
import { toPdfImageUrl } from '../services/images';
import { mergePdfs } from '../services/pdfEngine';
import { unlockPdf } from '../services/unlockPdf';
import { askPassword } from './dialogs';

/** Abren el selector de archivos del sistema. Hay que llamarlos dentro del toque de la persona. */
export interface FilePickers {
  openPdfs: () => void;
  mergeIntoActive: () => void;
  joinPdfs: () => void;
  imagesToPdf: () => void;
  insertImageAt: (pageIndex: number, pt: NormalizedPoint) => void;
}

interface FileInputsProps {
  pageRefs: MutableRefObject<Record<number, HTMLDivElement | null>>;
  openNewTab: OpenNewTab;
  onMergeIntoActive: (name: string, bytes: Uint8Array) => Promise<unknown>;
  onJoined: () => void;
  onInsertImage: (image: PdfOverlayObject) => void;
  showToast: (text: string) => void;
  runSafely: RunSafely;
}

export const FileInputs = React.forwardRef<FilePickers, FileInputsProps>(function FileInputs(
  { pageRefs, openNewTab, onMergeIntoActive, onJoined, onInsertImage, showToast, runSafely },
  ref
) {
  const openRef = useRef<HTMLInputElement>(null);
  const mergeRef = useRef<HTMLInputElement>(null);
  const joinRef = useRef<HTMLInputElement>(null);
  const imagesRef = useRef<HTMLInputElement>(null);
  const insertRef = useRef<HTMLInputElement>(null);
  const targetRef = useRef<{ pageIndex: number; pt: NormalizedPoint } | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      openPdfs: () => openRef.current?.click(),
      mergeIntoActive: () => mergeRef.current?.click(),
      joinPdfs: () => joinRef.current?.click(),
      imagesToPdf: () => imagesRef.current?.click(),
      insertImageAt: (pageIndex, pt) => {
        targetRef.current = { pageIndex, pt };
        insertRef.current?.click();
      },
    }),
    []
  );

  return (
    <>
      <input
        ref={openRef}
        type="file"
        accept="application/pdf,.pdf,.aes256"
        multiple
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files || []);
          for (const f of files) {
            const bytes = new Uint8Array(await f.arrayBuffer());
            await openNewTab(f.name, bytes);
          }
          e.target.value = '';
        }}
      />

      <input
        ref={mergeRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          await onMergeIntoActive(f.name, new Uint8Array(await f.arrayBuffer()));
        }}
      />

      <input
        ref={joinRef}
        type="file"
        accept="application/pdf"
        multiple
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (files.length === 0) return;
          try {
            const first = new Uint8Array(await files[0].arrayBuffer());
            if (files.length === 1) {
              await openNewTab(files[0].name, first);
              onJoined();
              showToast('PDF abierto. Pulsa «Unir» para añadir el segundo documento.');
              return;
            }
            showToast(`Uniendo ${files.length} archivos PDF...`);
            let { bytes: combined, isProtected } = await unlockPdf(files[0].name, first, askPassword);
            for (let i = 1; i < files.length; i++) {
              const next = await unlockPdf(files[i].name, new Uint8Array(await files[i].arrayBuffer()), askPassword);
              combined = await mergePdfs(combined, next.bytes);
              isProtected ||= next.isProtected;
            }
            await openNewTab(`Unido_${files.length}_PDFs.pdf`, combined, isProtected);
            onJoined();
            showToast(`¡Listo! ${files.length} PDFs unidos en un solo documento.`);
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'No se pudieron unir los archivos PDF.');
          }
        }}
      />

      <input
        ref={imagesRef}
        type="file"
        accept="image/*,.webp,.heic,.heif"
        multiple
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (files.length === 0) return;
          await runSafely(
            async () => openNewTab('Album_Imagenes.pdf', await createPdfFromImages(files)),
            'No se pudieron convertir las imágenes.'
          );
        }}
      />

      <input
        ref={insertRef}
        type="file"
        accept="image/*,.webp,.heic,.heif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          const target = targetRef.current;
          const page = target && pageRefs.current[target.pageIndex]?.querySelector('canvas');
          e.target.value = '';
          if (!f || !target) return;
          void runSafely(async () => {
            const imageDataUrl = await toPdfImageUrl(f);
            const img = new Image();
            img.src = imageDataUrl;
            await img.decode();
            // Conserva la proporción de la imagen sin salirse de la página.
            const pageRatio = page ? page.width / page.height : 1 / Math.SQRT2;
            const heightPerWidth = (img.naturalHeight / img.naturalWidth) * pageRatio;
            const width = Math.min(0.28, 0.4 / heightPerWidth);
            const height = width * heightPerWidth;
            const newImgObj: PdfOverlayObject = {
              id: `img-${Date.now()}`,
              pageIndex: target.pageIndex,
              kind: 'image',
              x: Math.min(target.pt.x, 1 - width),
              y: Math.min(target.pt.y, 1 - height),
              width,
              height,
              color: '#000000',
              opacity: 1,
              imageDataUrl,
              layerName: 'Imágenes',
              visible: true,
            };
            onInsertImage(newImgObj);
          }, 'No se pudo insertar la imagen.');
        }}
      />
    </>
  );
});
