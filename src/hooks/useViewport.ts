import { useCallback, useEffect, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Workspace } from './useWorkspace';

const clampZoom = (z: number) => Math.max(0.25, Math.min(4.0, Math.round(z * 100) / 100));

/** Zoom, ajuste a la ventana y saltos entre páginas. */
export function useViewport(workspace: Workspace, ensureProxy: (bytes: Uint8Array) => Promise<PDFDocumentProxy>) {
  const { setTabs, activeTab, activeTabRef, updateActiveTab } = workspace;
  const activeId = activeTab?.id;
  const viewportScrollRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const jumpToPage = useCallback((pageIndex: number) => {
    const cur = activeTabRef.current;
    if (!cur) return;
    const clamped = Math.max(0, Math.min(cur.pageCount - 1, pageIndex));
    setTabs((prev) => prev.map((t) => (t.id === cur.id ? { ...t, currentPage: clamped } : t)));
    const el = pageRefs.current[clamped];
    if (el) {
      // En saltos largos la animación tardaría segundos en llegar.
      const far = Math.abs(el.getBoundingClientRect().top) > window.innerHeight * 4;
      el.scrollIntoView({ behavior: far ? 'auto' : 'smooth', block: 'start' });
    }
  }, [activeTabRef, setTabs]);

  const setTabZoom = useCallback(
    (nextZoom: number) => {
      const clamped = clampZoom(nextZoom);
      updateActiveTab((t) => ({ ...t, zoom: clamped }));
    },
    [updateActiveTab]
  );

  const fitZoom = useCallback(
    async (mode: 'width' | 'page') => {
      const el = viewportScrollRef.current;
      const tab = activeTabRef.current;
      if (!el || !tab) return;
      const proxy = await ensureProxy(tab.pdfBytes);
      const page = await proxy.getPage(Math.min(tab.currentPage + 1, proxy.numPages));
      const size = page.getViewport({ scale: 1 });
      const css = getComputedStyle(el);
      const availW = el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - 4;
      const availH = el.clientHeight - parseFloat(css.paddingTop) - 72;
      const twoUp = tab.viewMode === 'two-page';
      const byWidth = twoUp ? (availW - 28) / 2 / size.width : availW / size.width;
      setTabZoom(mode === 'width' ? byWidth : Math.min(byWidth, availH / size.height));
    },
    [activeTabRef, ensureProxy, setTabZoom]
  );
  const handleFitWidth = useCallback(() => void fitZoom('width'), [fitZoom]);
  const handleFitPage = useCallback(() => void fitZoom('page'), [fitZoom]);

  // En el móvil, cada documento se muestra ajustado al ancho, también al reabrir la sesión
  useEffect(() => {
    if (activeId && window.innerWidth < 768) void fitZoom('width');
  }, [activeId, fitZoom]);

  // Ctrl + rueda y pellizco con dos dedos
  useEffect(() => {
    const el = viewportScrollRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const cur = activeTabRef.current;
        if (!cur) return;
        const step = e.deltaY < 0 ? 0.12 : -0.12;
        const next = clampZoom(cur.zoom + step);
        setTabs((prev) => prev.map((t) => (t.id === cur.id ? { ...t, zoom: next } : t)));
      }
    };

    let pinchStartDist = 0;
    let pinchStartZoom = 1;

    const getTouchDist = (touches: TouchList) =>
      Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2 && activeTabRef.current) {
        pinchStartDist = getTouchDist(e.touches);
        pinchStartZoom = activeTabRef.current.zoom;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartDist > 0 && activeTabRef.current) {
        e.preventDefault();
        const dist = getTouchDist(e.touches);
        const ratio = dist / pinchStartDist;
        const next = clampZoom(pinchStartZoom * ratio);
        const curId = activeTabRef.current.id;
        setTabs((prev) => prev.map((t) => (t.id === curId ? { ...t, zoom: next } : t)));
      }
    };

    const onTouchEnd = () => {
      pinchStartDist = 0;
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [activeId, activeTabRef, setTabs]);

  return { viewportScrollRef, pageRefs, jumpToPage, setTabZoom, handleFitWidth, handleFitPage };
}

export type Viewport = ReturnType<typeof useViewport>;
