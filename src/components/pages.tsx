import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { renderPdfPageToDataUrl } from '../services/pdfEngine';

/** Alto del rótulo «Página X de Y» y del margen que acompañan a cada hoja. */
const PAGE_CHROME = 46;

/**
 * Hueco de una página: ocupa su tamaño real, pero solo la dibuja cuando está cerca de la vista.
 * Así un documento de cientos de páginas no llena la memoria.
 */
export const PageSlot: React.FC<{
  pdfProxy: pdfjsLib.PDFDocumentProxy;
  pageIndex: number;
  zoom: number;
  scrollRef: React.RefObject<HTMLElement | null>;
  children: () => React.ReactNode;
}> = ({ pdfProxy, pageIndex, zoom, scrollRef, children }) => {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const [near, setNear] = useState(false);
  const [size, setSize] = useState({ width: 595.28, height: 841.89 });

  useEffect(() => {
    let active = true;
    pdfProxy
      .getPage(pageIndex + 1)
      .then((page) => {
        const { width, height } = page.getViewport({ scale: 1 });
        if (active) setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [pdfProxy, pageIndex]);

  useEffect(() => {
    const el = slotRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries[entries.length - 1].isIntersecting;
        // Una página en la que se está escribiendo no se retira aunque quede lejos.
        if (visible || !el.contains(document.activeElement)) setNear(visible);
      },
      { root: scrollRef.current, rootMargin: '1200px 600px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [scrollRef]);

  const width = Math.max(120, Math.floor(size.width * zoom));
  const height = Math.max(160, Math.floor(size.height * zoom));
  return (
    <div ref={slotRef} style={near ? undefined : { width, height: height + PAGE_CHROME }}>
      {near ? (
        children()
      ) : (
        <div className="bg-white rounded-sm ring-1 ring-black/10" style={{ height, marginTop: 22 }} />
      )}
    </div>
  );
};

/** Miniatura que se dibuja la primera vez que se ve. */
export const PageThumb: React.FC<{
  pdfProxy: pdfjsLib.PDFDocumentProxy | null;
  pageIndex: number;
  scale: number;
}> = ({ pdfProxy, pageIndex, scale }) => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [url, setUrl] = useState('');

  useEffect(() => {
    const el = boxRef.current;
    if (!el || !pdfProxy) return;
    let active = true;
    let timer = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        window.clearTimeout(timer);
        if (!entries[entries.length - 1].isIntersecting) return;
        // Al pasar deprisa por la lista no merece la pena dibujar cada página.
        timer = window.setTimeout(() => {
          observer.disconnect();
          renderPdfPageToDataUrl(pdfProxy, pageIndex, scale, 'image/jpeg')
            .then((u) => active && setUrl(u))
            .catch(() => undefined);
        }, 120);
      },
      { rootMargin: '300px' }
    );
    observer.observe(el);
    return () => {
      active = false;
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [pdfProxy, pageIndex, scale]);

  return (
    <div ref={boxRef} className="w-full h-full flex items-center justify-center text-xs text-slate-500">
      {url ? (
        <img src={url} alt={`Página ${pageIndex + 1}`} className="w-full h-full object-contain" />
      ) : (
        `Pág. ${pageIndex + 1}`
      )}
    </div>
  );
};
