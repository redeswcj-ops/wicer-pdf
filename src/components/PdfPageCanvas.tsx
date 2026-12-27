import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { Check, ExternalLink, MessageSquare, Trash2 } from 'lucide-react';
import {
  BatesConfig,
  HeaderFooterConfig,
  NativeTextBlock,
  NormalizedPoint,
  PdfOverlayObject,
  ReadingFilter,
  ScaleCalibration,
  StampPreset,
  ToolId,
  WatermarkConfig,
} from '../types/pdf';
import { PeerPresence } from '../services/p2pCollab';
import { askText } from './dialogs';
import { startPdfPageRender } from '../services/pdfEngine';
import {
  createScaleCalibration,
  measurePolygonRealArea,
  measurePolylineRealLength,
} from '../services/aecAndCompare';

interface PdfPageCanvasProps {
  pdfProxy: pdfjsLib.PDFDocumentProxy;
  pageIndex: number;
  totalPages: number;
  zoom: number;
  readingFilter: ReadingFilter;
  activeTool: ToolId;
  activeColor: string;
  activeStamp: StampPreset;
  nativeBlocks: NativeTextBlock[];
  objects: PdfOverlayObject[];
  selectedObjectId: string | null;
  onSelectObject: (id: string | null) => void;
  onUpdateNativeBlock: (blockId: string, patch: Partial<NativeTextBlock>) => void;
  onCreateNativeBlock: (block: NativeTextBlock) => void;
  onAddObject: (obj: PdfOverlayObject) => void;
  onUpdateObject: (id: string, patch: Partial<PdfOverlayObject>) => void;
  onDeleteObject: (id: string) => void;
  scaleCalibration: ScaleCalibration;
  onUpdateCalibration: (cal: ScaleCalibration) => void;
  onCropPage: (pageIndex: number, rect: { x: number; y: number; width: number; height: number }) => void;
  onSnapshotCaptured: (dataUrl: string) => void;
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  bates: BatesConfig;
  searchQuery: string;
  onJumpToPage: (p: number) => void;
  pendingSignatureDataUrl?: string | null;
  onConsumePendingSignature?: () => void;
  onRequestImageUploadAt: (pageIndex: number, pt: NormalizedPoint) => void;
  remoteCursors?: PeerPresence[];
  onCursorMoveNormalized?: (pageIndex: number, pt: NormalizedPoint) => void;
}

/** Contenido derecho dentro de una caja girada: mismo hueco, con los ejes intercambiados. */
function uprightStyle(turn: number, boxW: number, boxH: number): React.CSSProperties {
  const sideways = turn % 180 !== 0;
  return {
    position: 'absolute',
    left: turn === 90 || turn === 180 ? boxW : 0,
    top: turn === 180 || turn === 270 ? boxH : 0,
    width: sideways ? boxH : boxW,
    height: sideways ? boxW : boxH,
    transform: turn ? `rotate(${turn}deg)` : undefined,
    transformOrigin: '0 0',
  };
}

/** Letras equivalentes a las que se usarán al exportar. */
const BLOCK_FONTS: Record<string, string> = {
  sans: 'Helvetica, Arial, sans-serif',
  serif: '"Times New Roman", Times, serif',
  mono: '"Courier New", Courier, monospace',
};

/** El color más repetido justo alrededor de una zona de la página. */
function colorAround(
  canvas: HTMLCanvasElement,
  box: { x: number; y: number; width: number; height: number }
): string | undefined {
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return undefined;
    const x0 = Math.max(0, Math.floor(box.x * canvas.width) - 2);
    const y0 = Math.max(0, Math.floor(box.y * canvas.height) - 2);
    const w = Math.max(1, Math.min(canvas.width - x0, Math.ceil(box.width * canvas.width) + 4));
    const h = Math.max(1, Math.min(canvas.height - y0, Math.ceil(box.height * canvas.height) + 4));
    const { data } = ctx.getImageData(x0, y0, w, h);
    const votes = new Map<string, number>();
    let best = '';
    const vote = (x: number, y: number) => {
      const i = (y * w + x) * 4;
      const hex = '#' + [data[i], data[i + 1], data[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('');
      votes.set(hex, (votes.get(hex) ?? 0) + 1);
      if (!best || votes.get(hex)! > votes.get(best)!) best = hex;
    };
    for (let x = 0; x < w; x++) [0, h - 1].forEach((y) => vote(x, y));
    for (let y = 0; y < h; y++) [0, w - 1].forEach((x) => vote(x, y));
    return best || undefined;
  } catch {
    return undefined;
  }
}

export const PdfPageCanvas: React.FC<PdfPageCanvasProps> = ({
  pdfProxy,
  pageIndex,
  totalPages,
  zoom,
  readingFilter,
  activeTool,
  activeColor,
  activeStamp,
  nativeBlocks,
  objects,
  selectedObjectId,
  onSelectObject,
  onUpdateNativeBlock,
  onCreateNativeBlock,
  onAddObject,
  onUpdateObject,
  onDeleteObject,
  scaleCalibration,
  onUpdateCalibration,
  onCropPage,
  onSnapshotCaptured,
  watermark,
  headerFooter,
  bates,
  searchQuery,
  onJumpToPage,
  pendingSignatureDataUrl,
  onConsumePendingSignature,
  onRequestImageUploadAt,
  remoteCursors = [],
  onCursorMoveNormalized,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [basePageSize, setBasePageSize] = useState<{ width: number; height: number }>({ width: 595.28, height: 841.89 });

  const dims = {
    width: Math.max(120, Math.floor(basePageSize.width * zoom)),
    height: Math.max(160, Math.floor(basePageSize.height * zoom)),
  };

  // Interactive drawing / dragging states
  const [dragStart, setDragStart] = useState<NormalizedPoint | null>(null);
  const [dragCurrent, setDragCurrent] = useState<NormalizedPoint | null>(null);
  const [freehandPts, setFreehandPts] = useState<NormalizedPoint[]>([]);
  const [polyPts, setPolyPts] = useState<NormalizedPoint[]>([]);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [movingObj, setMovingObj] = useState<{
    id: string;
    startPt: NormalizedPoint;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    pdfProxy.getPage(pageIndex + 1).then((p) => {
      if (!active) return;
      const vp = p.getViewport({ scale: 1 });
      setBasePageSize({ width: vp.width, height: vp.height });
    });
    return () => {
      active = false;
    };
  }, [pdfProxy, pageIndex]);

  useEffect(() => {
    if (!canvasRef.current) return;
    const handle = startPdfPageRender(pdfProxy, pageIndex, canvasRef.current, zoom);
    handle.promise.catch(() => {
      // Cancelled render during rapid zoom is expected
    });
    return () => {
      handle.cancel();
    };
  }, [pdfProxy, pageIndex, zoom]);

  // Reset multi-point measurement buffer if tool changes
  useEffect(() => {
    setPolyPts([]);
    setDragStart(null);
    setDragCurrent(null);
  }, [activeTool]);

  const getNormalizedPoint = (e: React.PointerEvent | React.MouseEvent): NormalizedPoint => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  /** Cambia un texto; la primera vez guarda el color que hay detrás, para taparlo sin que se note. */
  const editBlock = (blk: NativeTextBlock, patch: Partial<NativeTextBlock>) => {
    const bgColor = blk.bgColor ?? (canvasRef.current ? colorAround(canvasRef.current, blk) : undefined);
    onUpdateNativeBlock(blk.id, bgColor ? { bgColor, ...patch } : patch);
  };

  const isTouchDrawingTool =
    activeTool === 'patch-text' ||
    activeTool === 'freehand' ||
    activeTool === 'highlight' ||
    activeTool === 'underline' ||
    activeTool === 'strikeout' ||
    activeTool === 'rect' ||
    activeTool === 'ellipse' ||
    activeTool === 'cloud' ||
    activeTool === 'line' ||
    activeTool === 'arrow' ||
    activeTool === 'redact-area' ||
    activeTool === 'crop' ||
    activeTool === 'snapshot';

  const handlePointerDown = async (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const pt = getNormalizedPoint(e);

    // If user just created an eSignature in modal, place it right where they click!
    if (pendingSignatureDataUrl) {
      onAddObject({
        id: `sig-${Date.now()}`,
        pageIndex,
        kind: 'signature',
        x: Math.max(0, pt.x - 0.11),
        y: Math.max(0, pt.y - 0.04),
        width: 0.22,
        height: 0.08,
        color: '#0f172a',
        opacity: 1,
        imageDataUrl: pendingSignatureDataUrl,
        layerName: 'Firmas',
        visible: true,
      });
      onConsumePendingSignature?.();
      return;
    }

    if (activeTool === 'hand' || activeTool === 'edit-native-text') {
      onSelectObject(null);
      return;
    }

    if (activeTool === 'select') {
      onSelectObject(null);
      return;
    }

    if (activeTool === 'add-image') {
      onRequestImageUploadAt(pageIndex, pt);
      return;
    }

    if (activeTool === 'add-text' || activeTool === 'sticky-note' || activeTool === 'callout') {
      const defaultText =
        activeTool === 'sticky-note'
          ? 'Nota de revisión...'
          : activeTool === 'callout'
            ? 'Observación técnica'
            : 'Nuevo texto editable';
      const newObj: PdfOverlayObject = {
        id: `obj-${Date.now()}`,
        pageIndex,
        kind: activeTool === 'add-text' ? 'text' : activeTool,
        x: pt.x,
        y: pt.y,
        width: activeTool === 'sticky-note' ? 0.25 : 0.28,
        height: activeTool === 'sticky-note' ? 0.08 : 0.045,
        text: defaultText,
        color: activeTool === 'add-text' ? activeColor : '#1e40af',
        opacity: 1,
        fontSize: 12,
        author: 'Yo',
        createdAt: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
        status: 'open',
        replies: [],
        layerName: 'Anotaciones',
        visible: true,
      };
      onAddObject(newObj);
      onSelectObject(newObj.id);
      return;
    }

    if (activeTool === 'stamp') {
      const stampColor =
        activeStamp === 'APROBADO' || activeStamp === 'PAGADO'
          ? '#059669'
          : activeStamp === 'CONFIDENCIAL' || activeStamp === 'URGENTE'
            ? '#dc2626'
            : '#2563eb';
      const newObj: PdfOverlayObject = {
        id: `stamp-${Date.now()}`,
        pageIndex,
        kind: 'stamp',
        x: Math.max(0, pt.x - 0.11),
        y: Math.max(0, pt.y - 0.035),
        width: 0.23,
        height: 0.068,
        color: stampColor,
        opacity: 0.92,
        stampPreset: activeStamp,
        includeTimestamp: true,
        layerName: 'Sellos',
        visible: true,
      };
      onAddObject(newObj);
      onSelectObject(newObj.id);
      return;
    }

    if (activeTool === 'link') {
      const target = await askText({
        title: 'Añadir enlace',
        label: 'Dirección web o número de página',
        placeholder: 'https://… o 2',
        confirmLabel: 'Añadir',
      });
      if (!target?.trim()) return;
      const asPage = /^\d+$/.test(target.trim()) ? parseInt(target.trim(), 10) - 1 : undefined;
      onAddObject({
        id: `lnk-${Date.now()}`,
        pageIndex,
        kind: 'link',
        x: pt.x,
        y: pt.y,
        width: 0.22,
        height: 0.035,
        color: '#2563eb',
        opacity: 0.85,
        linkUrl: asPage === undefined ? target.trim() : undefined,
        targetPage: asPage,
        text: asPage !== undefined ? `Ir a Pág. ${asPage + 1}` : target.trim(),
        layerName: 'Enlaces',
        visible: true,
      });
      return;
    }

    if (activeTool === 'form-text' || activeTool === 'form-checkbox' || activeTool === 'form-dropdown') {
      const fType =
        activeTool === 'form-checkbox' ? 'checkbox' : activeTool === 'form-dropdown' ? 'dropdown' : 'text';
      const newField: PdfOverlayObject = {
        id: `fld-${Date.now()}`,
        pageIndex,
        kind: 'form-field',
        x: pt.x,
        y: pt.y,
        width: fType === 'checkbox' ? 0.032 : 0.26,
        height: fType === 'checkbox' ? 0.024 : 0.034,
        color: '#2563eb',
        fillColor: '#eff6ff',
        opacity: 1,
        fieldName: `campo_${fType}_${objects.length + 1}`,
        fieldType: fType,
        fieldValue: fType === 'checkbox' ? true : fType === 'dropdown' ? 'Opción A' : '',
        fieldOptions: fType === 'dropdown' ? ['Opción A', 'Opción B', 'Opción C'] : undefined,
        layerName: 'Formularios',
        visible: true,
      };
      onAddObject(newField);
      onSelectObject(newField.id);
      return;
    }

    // Multi-point AEC tools: calibrate, distance, perimeter, area
    if (
      activeTool === 'measure-calibrate' ||
      activeTool === 'measure-distance' ||
      activeTool === 'measure-perimeter' ||
      activeTool === 'measure-area'
    ) {
      const nextPts = [...polyPts, pt];
      if ((activeTool === 'measure-calibrate' || activeTool === 'measure-distance') && nextPts.length === 2) {
        if (activeTool === 'measure-calibrate') {
          const input = await askText({
            title: 'Calibrar la escala',
            message: 'Escribe la distancia real entre los dos puntos que has marcado.',
            label: `Distancia (${scaleCalibration.unit})`,
            placeholder: '5',
            confirmLabel: 'Calibrar',
          });
          const val = parseFloat((input ?? '').replace(',', '.'));
          if (!isNaN(val) && val > 0) {
            onUpdateCalibration(
              createScaleCalibration(nextPts[0], nextPts[1], val, scaleCalibration.unit, `Calibrado (${val} ${scaleCalibration.unit})`)
            );
          }
        } else {
          const dist = measurePolylineRealLength(nextPts, scaleCalibration);
          onAddObject({
            id: `meas-${Date.now()}`,
            pageIndex,
            kind: 'measurement',
            x: Math.min(nextPts[0].x, nextPts[1].x),
            y: Math.min(nextPts[0].y, nextPts[1].y),
            width: Math.abs(nextPts[1].x - nextPts[0].x),
            height: Math.abs(nextPts[1].y - nextPts[0].y),
            points: nextPts,
            color: '#e11d48',
            strokeWidth: 2,
            opacity: 1,
            measurementKind: 'distance',
            measuredLabel: `${dist.toFixed(2)} ${scaleCalibration.unit}`,
            layerName: 'Mediciones AEC',
            visible: true,
          });
        }
        setPolyPts([]);
      } else {
        setPolyPts(nextPts);
      }
      return;
    }

    if (activeTool === 'freehand') {
      setFreehandPts([pt]);
      setDragStart(pt);
      return;
    }

    // Rectangular / Line drag tools
    setDragStart(pt);
    setDragCurrent(pt);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const pt = getNormalizedPoint(e);
    onCursorMoveNormalized?.(pageIndex, pt);

    if (movingObj) {
      const dx = pt.x - movingObj.startPt.x;
      const dy = pt.y - movingObj.startPt.y;
      onUpdateObject(movingObj.id, {
        x: Math.max(0, Math.min(0.95, movingObj.origX + dx)),
        y: Math.max(0, Math.min(0.95, movingObj.origY + dy)),
      });
      return;
    }

    if (!dragStart) return;
    if (activeTool === 'freehand') {
      setFreehandPts((prev) => [...prev, pt]);
    } else {
      setDragCurrent(pt);
    }
  };

  const handlePointerUp = () => {
    if (movingObj) {
      setMovingObj(null);
      return;
    }

    if (!dragStart) return;

    if (activeTool === 'freehand' && freehandPts.length >= 2) {
      const xs = freehandPts.map((p) => p.x);
      const ys = freehandPts.map((p) => p.y);
      onAddObject({
        id: `ink-${Date.now()}`,
        pageIndex,
        kind: 'freehand',
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(0.01, Math.max(...xs) - Math.min(...xs)),
        height: Math.max(0.01, Math.max(...ys) - Math.min(...ys)),
        points: freehandPts,
        color: activeColor,
        strokeWidth: 2.2,
        opacity: 1,
        layerName: 'Anotaciones',
        visible: true,
      });
      setFreehandPts([]);
      setDragStart(null);
      return;
    }

    if (dragCurrent) {
      const rx = Math.min(dragStart.x, dragCurrent.x);
      const ry = Math.min(dragStart.y, dragCurrent.y);
      const rw = Math.abs(dragCurrent.x - dragStart.x);
      const rh = Math.abs(dragCurrent.y - dragStart.y);

      if (rw > 0.008 || rh > 0.008) {
        if (activeTool === 'snapshot' && canvasRef.current) {
          const c = canvasRef.current;
          const snap = document.createElement('canvas');
          snap.width = Math.max(10, Math.floor(rw * c.width));
          snap.height = Math.max(10, Math.floor(rh * c.height));
          const sCtx = snap.getContext('2d');
          if (sCtx) {
            sCtx.drawImage(
              c,
              rx * c.width,
              ry * c.height,
              rw * c.width,
              rh * c.height,
              0,
              0,
              snap.width,
              snap.height
            );
            onSnapshotCaptured(snap.toDataURL('image/png'));
          }
        } else if (activeTool === 'patch-text') {
          // Instant background-matched cover & rewrite without needing OCR!
          let sampledBg = '#ffffff';
          let sampledFg = '#111827';
          if (canvasRef.current) {
            const c = canvasRef.current;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              try {
                const sx = Math.max(0, Math.floor(rx * c.width));
                const sy = Math.max(0, Math.floor(ry * c.height));
                const sw = Math.max(2, Math.min(c.width - sx, Math.ceil(rw * c.width)));
                const sh = Math.max(2, Math.min(c.height - sy, Math.ceil(rh * c.height)));
                const data = ctx.getImageData(sx, sy, sw, sh).data;
                let lr = 0, lg = 0, lb = 0, lc = 0;
                let dr = 0, dg = 0, db = 0, dc = 0;
                for (let i = 0; i < data.length; i += 16) {
                  const r = data[i], g = data[i + 1], b = data[i + 2];
                  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                  if (lum >= 185) { lr += r; lg += g; lb += b; lc++; }
                  else if (lum < 110) { dr += r; dg += g; db += b; dc++; }
                }
                const toHex = (r: number, g: number, b: number) =>
                  '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
                if (lc > 0) sampledBg = toHex(lr / lc, lg / lc, lb / lc);
                if (dc > 0) sampledFg = toHex(dr / dc, dg / dc, db / dc);
              } catch {
                // Keep defaults
              }
            }
          }
          const newPatchId = `patch-${pageIndex}-${Date.now()}`;
          const fontSizePt = Math.max(5, Math.min(28, Math.round(rh * basePageSize.height * 0.72 * 10) / 10));
          onCreateNativeBlock({
            id: newPatchId,
            pageIndex,
            originalText: '',
            currentText: '',
            x: rx,
            y: ry,
            width: Math.max(0.02, rw),
            height: Math.max(0.012, rh),
            fontSizePt,
            fontFamily: 'sans',
            color: sampledFg,
            bgColor: sampledBg,
            bold: false,
            italic: false,
            isModified: true,
            isDeleted: false,
          });
          setEditingBlockId(newPatchId);
        } else if (activeTool === 'crop') {
          onCropPage(pageIndex, { x: rx, y: ry, width: rw, height: rh });
        } else if (activeTool === 'line' || activeTool === 'arrow') {
          onAddObject({
            id: `ln-${Date.now()}`,
            pageIndex,
            kind: activeTool,
            x: rx,
            y: ry,
            width: rw,
            height: rh,
            points: [dragStart, dragCurrent],
            color: activeColor,
            strokeWidth: 2.2,
            opacity: 1,
            layerName: 'Anotaciones',
            visible: true,
          });
        } else if (
          activeTool === 'highlight' ||
          activeTool === 'underline' ||
          activeTool === 'strikeout' ||
          activeTool === 'rect' ||
          activeTool === 'ellipse' ||
          activeTool === 'cloud' ||
          activeTool === 'redact-area'
        ) {
          const isRedact = activeTool === 'redact-area';
          onAddObject({
            id: `shape-${Date.now()}`,
            pageIndex,
            kind: isRedact ? 'redaction' : activeTool,
            x: rx,
            y: ry,
            width: Math.max(0.015, rw),
            height: Math.max(0.012, rh),
            color: isRedact ? '#dc2626' : activeTool === 'highlight' ? '#facc15' : activeColor,
            strokeWidth: 2,
            opacity: activeTool === 'highlight' ? 0.38 : 1,
            redactionApplied: false,
            overlayLabel: isRedact ? '[CONFIDENCIAL]' : undefined,
            layerName: isRedact ? 'Censura RGPD' : 'Anotaciones',
            visible: true,
          });
        }
      }
    }

    setDragStart(null);
    setDragCurrent(null);
  };

  const finishPolygonMeasurement = () => {
    if (polyPts.length < 2) {
      setPolyPts([]);
      return;
    }
    const xs = polyPts.map((p) => p.x);
    const ys = polyPts.map((p) => p.y);

    if (activeTool === 'measure-perimeter') {
      const len = measurePolylineRealLength(polyPts, scaleCalibration);
      onAddObject({
        id: `perim-${Date.now()}`,
        pageIndex,
        kind: 'measurement',
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
        points: polyPts,
        color: '#0284c7',
        strokeWidth: 2,
        opacity: 1,
        measurementKind: 'perimeter',
        measuredLabel: `Perímetro: ${len.toFixed(2)} ${scaleCalibration.unit}`,
        layerName: 'Mediciones AEC',
        visible: true,
      });
    } else if (activeTool === 'measure-area' && polyPts.length >= 3) {
      const area = measurePolygonRealArea(polyPts, scaleCalibration);
      onAddObject({
        id: `area-${Date.now()}`,
        pageIndex,
        kind: 'measurement',
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
        points: polyPts,
        color: '#059669',
        fillColor: '#10b981',
        strokeWidth: 2,
        opacity: 1,
        measurementKind: 'area',
        measuredLabel: `Área: ${area.toFixed(2)} ${scaleCalibration.unit}²`,
        layerName: 'Mediciones AEC',
        visible: true,
      });
    }
    setPolyPts([]);
  };

  const filterClass =
    readingFilter === 'dark'
      ? 'pdf-filter-dark'
      : readingFilter === 'sepia'
        ? 'pdf-filter-sepia'
        : readingFilter === 'eink'
          ? 'pdf-filter-eink'
          : readingFilter === 'blueprint'
            ? 'pdf-filter-blueprint'
            : 'pdf-filter-normal';

  const qNorm = searchQuery.trim().toLowerCase();
  const activeEditingBlock = editingBlockId ? nativeBlocks.find((b) => b.id === editingBlockId) || null : null;

  return (
    <div className="relative flex flex-col items-center mb-6">
      {/* Page Badge + Active Multi-Point Measurement Banner */}
      <div className="flex items-center justify-between w-full max-w-full mb-1.5 px-1 text-xs text-app-muted">
        <span>
          Página <strong className="text-app-text">{pageIndex + 1}</strong> de {totalPages}
        </span>
        {polyPts.length > 0 && (
          <div className="flex items-center gap-2 bg-app-accent text-white px-2.5 py-0.5 rounded-full text-xs shadow">
            <span>{polyPts.length} puntos marcados</span>
            {(activeTool === 'measure-perimeter' || activeTool === 'measure-area') && polyPts.length >= 2 && (
              <button
                type="button"
                onClick={finishPolygonMeasurement}
                className="flex items-center gap-1 bg-white text-app-accent font-semibold px-2 py-0.5 rounded-full"
              >
                <Check className="w-3 h-3" /> Terminar
              </button>
            )}
          </div>
        )}
      </div>

      {/* Interactive PDF Page Surface */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ width: dims.width, height: dims.height }}
        className={`relative bg-white shadow-lg shadow-black/10 rounded-sm overflow-hidden ring-1 ring-black/10 ${
          isTouchDrawingTool ? 'touch-none' : ''
        } ${
          activeTool === 'hand'
            ? 'cursor-grab'
            : activeTool === 'edit-native-text'
              ? 'cursor-text'
              : activeTool === 'select'
                ? 'cursor-default'
                : 'cursor-crosshair'
        }`}
      >
        {/* Underlying High-DPI PDF.js Canvas */}
        <canvas ref={canvasRef} className={`block w-full h-full pointer-events-none ${filterClass}`} />

        {/* Live Watermark Visual Preview */}
        {watermark.enabled && watermark.text && (
          <div
            className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden"
            style={{ opacity: watermark.opacity }}
          >
            <span
              style={{
                color: watermark.color,
                fontSize: `${watermark.fontSize * zoom}px`,
                transform: `rotate(${-watermark.rotation}deg)`,
              }}
              className="font-semibold tracking-widest uppercase whitespace-nowrap select-none"
            >
              {watermark.text}
            </span>
          </div>
        )}

        {/* Live Header / Footer & Legal Bates Numbering Preview */}
        {headerFooter.enabled && (
          <>
            <div
              className="absolute top-2 left-5 right-5 flex justify-between pointer-events-none font-sans"
              style={{ fontSize: `${headerFooter.fontSize * zoom}px`, color: headerFooter.color }}
            >
              <span>{headerFooter.headerLeft.replace('{page}', String(pageIndex + 1)).replace('{total}', String(totalPages))}</span>
              <span>{headerFooter.headerCenter.replace('{page}', String(pageIndex + 1)).replace('{total}', String(totalPages))}</span>
              <span>{headerFooter.headerRight.replace('{page}', String(pageIndex + 1)).replace('{total}', String(totalPages))}</span>
            </div>
            <div
              className="absolute bottom-2 left-5 right-5 flex justify-between pointer-events-none font-sans"
              style={{ fontSize: `${headerFooter.fontSize * zoom}px`, color: headerFooter.color }}
            >
              <span>{headerFooter.footerLeft.replace('{page}', String(pageIndex + 1)).replace('{total}', String(totalPages))}</span>
              <span>{headerFooter.footerCenter.replace('{page}', String(pageIndex + 1)).replace('{total}', String(totalPages))}</span>
              <span>{headerFooter.footerRight.replace('{page}', String(pageIndex + 1)).replace('{total}', String(totalPages))}</span>
            </div>
          </>
        )}

        {bates.enabled && (
          <div
            className={`absolute pointer-events-none font-mono font-bold text-blue-800 ${
              bates.position === 'top-right'
                ? 'top-2 right-5'
                : bates.position === 'top-left'
                  ? 'top-2 left-5'
                  : bates.position === 'bottom-right'
                    ? 'bottom-2 right-5'
                    : 'bottom-2 left-5'
            }`}
            style={{ fontSize: `${9.5 * zoom}px` }}
          >
            {bates.prefix}
            {String(bates.startNumber + pageIndex).padStart(bates.digits, '0')}
            {bates.suffix}
          </div>
        )}

        {/* Search Query Matches Highlight Layer */}
        {qNorm.length >= 2 &&
          nativeBlocks
            .filter((b) => !b.isDeleted && b.currentText.toLowerCase().includes(qNorm))
            .map((b) => (
              <div
                key={`search-${b.id}`}
                style={{
                  left: `${b.x * 100}%`,
                  top: `${b.y * 100}%`,
                  width: `${b.width * 100}%`,
                  height: `${b.height * 100}%`,
                }}
                className="absolute bg-amber-400/45 ring-2 ring-amber-500 rounded-sm pointer-events-none highlight-flash"
              />
            ))}

        {/* NATIVE PDF TEXT STREAM EDITING LAYER (Foxit / Acrobat Direct Paragraph/Line Edit) */}
        {nativeBlocks.map((blk) => {
          const isEditingThis = editingBlockId === blk.id;
          const showInteractive = activeTool === 'edit-native-text' || blk.isModified || blk.isDeleted;
          if (!showInteractive) return null;

          if (blk.isDeleted && activeTool !== 'edit-native-text') {
            return (
              <div
                key={blk.id}
                style={{
                  left: `${blk.x * 100}%`,
                  top: `${blk.y * 100}%`,
                  width: `${blk.width * 100}%`,
                  height: `${blk.height * 100}%`,
                  backgroundColor: blk.bgColor || '#ffffff',
                }}
                className="absolute pointer-events-none"
              />
            );
          }

          return (
            <div
              key={blk.id}
              onClick={(e) => {
                if (activeTool === 'edit-native-text' || activeTool === 'patch-text') {
                  e.stopPropagation();
                  setEditingBlockId(blk.id);
                }
              }}
              onPointerDown={(e) => {
                if (activeTool === 'edit-native-text' || activeTool === 'patch-text') {
                  e.stopPropagation();
                }
              }}
              style={{
                left: `${blk.x * 100}%`,
                top: `${blk.y * 100}%`,
                minWidth: `${Math.max(blk.width * 100, activeTool === 'edit-native-text' ? 2.5 : 0)}%`,
                minHeight: `${Math.max(blk.height * 100, activeTool === 'edit-native-text' ? 1.4 : 0)}%`,
                backgroundColor: blk.isModified || blk.isDeleted ? blk.bgColor || '#ffffff' : undefined,
              }}
              className={`absolute transition-all flex items-center ${
                isEditingThis
                  ? 'ring-2 ring-app-accent z-30 shadow-md rounded-xs'
                  : blk.isModified || blk.isDeleted
                    ? 'ring-1 ring-app-accent/50 hover:ring-app-accent z-10'
                    : 'bg-[#0071e3]/10 ring-1 ring-[#0071e3]/40 hover:bg-[#0071e3]/20 hover:ring-[#0071e3] rounded-xs cursor-pointer z-10'
              }`}
              title={activeTool === 'edit-native-text' ? `Toca para editar: "${blk.currentText}"` : undefined}
            >
              {(blk.isModified || blk.isDeleted) && (
                <span
                  style={{
                    ...(blk.rotation
                      ? {
                          ...uprightStyle(
                            blk.rotation,
                            blk.width * dims.width,
                            blk.height * dims.height
                          ),
                          width: 'max-content',
                          backgroundColor: blk.bgColor || '#ffffff',
                        }
                      : {}),
                    fontSize: `${blk.fontSizePt * zoom}px`,
                    fontFamily: BLOCK_FONTS[blk.fontFamily ?? 'sans'],
                    fontWeight: blk.bold ? 700 : 400,
                    fontStyle: blk.italic ? 'italic' : 'normal',
                    color: blk.color,
                    lineHeight: 1.15,
                  }}
                  className="block whitespace-nowrap select-none"
                >
                  {blk.isDeleted ? '' : blk.currentText}
                </span>
              )}
            </div>
          );
        })}

        {/* SVG VECTOR LAYER FOR FREEHAND, LINES, ARROWS, REVISION CLOUDS & AEC MEASUREMENTS */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 1000 1000" preserveAspectRatio="none">
          <defs>
            <marker id={`arrowhead-${pageIndex}`} markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" fill={activeColor} />
            </marker>
          </defs>

          {objects
            .filter(
              (o) =>
                o.visible !== false &&
                (o.kind === 'freehand' || o.kind === 'line' || o.kind === 'arrow' || o.kind === 'measurement')
            )
            .map((obj) => {
              const pts = obj.points || [];
              if (pts.length < 2) return null;
              const polyStr = pts.map((p) => `${p.x * 1000},${p.y * 1000}`).join(' ');
              const isArea = obj.kind === 'measurement' && obj.measurementKind === 'area';

              return (
                <g key={obj.id}>
                  {isArea ? (
                    <polygon
                      points={polyStr}
                      fill={obj.fillColor || obj.color}
                      fillOpacity={0.22}
                      stroke={obj.color}
                      strokeWidth={(obj.strokeWidth || 2) * 1.6}
                    />
                  ) : (
                    <polyline
                      points={polyStr}
                      fill="none"
                      stroke={obj.color}
                      strokeWidth={(obj.strokeWidth || 2) * 1.6}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      markerEnd={obj.kind === 'arrow' ? `url(#arrowhead-${pageIndex})` : undefined}
                    />
                  )}
                </g>
              );
            })}

          {/* Live in-progress Freehand / Line / Polyline Preview */}
          {freehandPts.length >= 2 && (
            <polyline
              points={freehandPts.map((p) => `${p.x * 1000},${p.y * 1000}`).join(' ')}
              fill="none"
              stroke={activeColor}
              strokeWidth={3}
              strokeLinecap="round"
            />
          )}

          {dragStart && dragCurrent && (activeTool === 'line' || activeTool === 'arrow') && (
            <line
              x1={dragStart.x * 1000}
              y1={dragStart.y * 1000}
              x2={dragCurrent.x * 1000}
              y2={dragCurrent.y * 1000}
              stroke={activeColor}
              strokeWidth={3}
              strokeDasharray="6 4"
            />
          )}

          {polyPts.length >= 1 && (
            <g>
              {polyPts.length >= 2 && (
                <polyline
                  points={polyPts.map((p) => `${p.x * 1000},${p.y * 1000}`).join(' ')}
                  fill={activeTool === 'measure-area' ? 'rgba(16,185,129,0.2)' : 'none'}
                  stroke="#f43f5e"
                  strokeWidth={3}
                  strokeDasharray="5 3"
                />
              )}
              {polyPts.map((p, idx) => (
                <circle key={idx} cx={p.x * 1000} cy={p.y * 1000} r={5} fill="#f43f5e" />
              ))}
            </g>
          )}
        </svg>

        {/* HTML OVERLAY OBJECTS (ANNOTATIONS, STAMPS, SIGNATURES, REDACTIONS, ACROFORMS, LABELS) */}
        {objects
          .filter((o) => o.visible !== false)
          .map((obj) => {
            const isSelected = selectedObjectId === obj.id;

            // Measurement badge pill
            if (obj.kind === 'measurement' && obj.measuredLabel && obj.points?.length) {
              const mid = obj.points[Math.floor(obj.points.length / 2)];
              return (
                <div
                  key={`lbl-${obj.id}`}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    if (activeTool === 'eraser') onDeleteObject(obj.id);
                    else onSelectObject(obj.id);
                  }}
                  style={{ left: `${mid.x * 100}%`, top: `${mid.y * 100}%`, borderColor: obj.color, color: obj.color }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded bg-white/95 border font-mono font-bold text-[11px] shadow cursor-pointer z-20 whitespace-nowrap"
                >
                  {obj.measuredLabel}
                </div>
              );
            }

            if (obj.kind === 'freehand' || obj.kind === 'line' || obj.kind === 'arrow') {
              return null;
            }

            return (
              <div
                key={obj.id}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  if (activeTool === 'eraser') {
                    onDeleteObject(obj.id);
                    return;
                  }
                  onSelectObject(obj.id);
                  if (!obj.locked && (activeTool === 'select' || activeTool === 'hand')) {
                    setMovingObj({
                      id: obj.id,
                      startPt: getNormalizedPoint(e),
                      origX: obj.x,
                      origY: obj.y,
                    });
                  }
                }}
                style={{
                  left: `${obj.x * 100}%`,
                  top: `${obj.y * 100}%`,
                  width: `${obj.width * 100}%`,
                  height: `${obj.height * 100}%`,
                }}
                className={`absolute group ${isSelected ? 'ring-2 ring-app-accent z-20' : 'z-10'}`}
              >
                <div style={uprightStyle(obj.rotation ?? 0, obj.width * dims.width, obj.height * dims.height)}>
                  {obj.kind === 'highlight' && (
                    <div className="w-full h-full mix-blend-multiply" style={{ backgroundColor: obj.color, opacity: 0.42 }} />
                  )}

                  {obj.kind === 'underline' && (
                    <div className="w-full h-full border-b-2" style={{ borderColor: obj.color }} />
                  )}

                  {obj.kind === 'strikeout' && (
                    <div className="w-full h-1/2 border-b-2" style={{ borderColor: obj.color }} />
                  )}

                  {obj.kind === 'rect' && (
                    <div
                      className="w-full h-full"
                      style={{
                        border: `${obj.strokeWidth || 2}px solid ${obj.color}`,
                        backgroundColor: obj.fillColor ? `${obj.fillColor}33` : 'transparent',
                      }}
                    />
                  )}

                  {obj.kind === 'cloud' && (
                    <div
                      className="w-full h-full rounded-xl border-dashed"
                      style={{
                        borderWidth: obj.strokeWidth || 2,
                        borderColor: obj.color,
                        backgroundColor: obj.fillColor ? `${obj.fillColor}33` : 'transparent',
                      }}
                    />
                  )}

                  {obj.kind === 'ellipse' && (
                    <div
                      className="w-full h-full rounded-full"
                      style={{ border: `${obj.strokeWidth || 2}px solid ${obj.color}` }}
                    />
                  )}

                  {(obj.kind === 'text' || obj.kind === 'callout' || obj.kind === 'sticky-note') && (
                    <div
                      className={`w-full h-full p-1 flex items-start gap-1 overflow-hidden ${
                        obj.kind === 'sticky-note'
                          ? 'bg-amber-200/95 border border-amber-500 rounded shadow-md text-slate-900'
                          : obj.kind === 'callout'
                            ? 'bg-blue-50/95 border-l-4 border-blue-600 shadow text-slate-900'
                            : 'bg-transparent'
                      }`}
                    >
                      {obj.kind === 'sticky-note' && <MessageSquare className="w-3.5 h-3.5 text-app-warn shrink-0 mt-0.5" />}
                      <textarea
                        value={obj.text || ''}
                        onChange={(e) => onUpdateObject(obj.id, { text: e.target.value })}
                        onMouseDown={(e) => e.stopPropagation()}
                        style={{
                          color: obj.kind === 'text' ? obj.color : '#0f172a',
                          fontSize: `${(obj.fontSize || 12) * zoom * 0.85}px`,
                        }}
                        className="w-full h-full bg-transparent resize-none focus:outline-none leading-tight font-medium"
                      />
                    </div>
                  )}

                  {obj.kind === 'stamp' && (
                    <div
                      style={{ borderColor: obj.color, color: obj.color }}
                      className="w-full h-full border-[3px] border-double rounded-md flex flex-col items-center justify-center bg-white/80 px-2 select-none shadow-sm -rotate-3"
                    >
                      <span className="font-semibold tracking-widest text-xs sm:text-sm uppercase leading-none">
                        {obj.stampPreset || 'APROBADO'}
                      </span>
                      {obj.includeTimestamp && (
                        <span className="text-xs font-mono mt-0.5">{new Date().toLocaleDateString('es-ES')}</span>
                      )}
                    </div>
                  )}

                  {(obj.kind === 'image' || obj.kind === 'signature') && obj.imageDataUrl && (
                    <img
                      src={obj.imageDataUrl}
                      alt={obj.kind}
                      className="w-full h-full object-contain pointer-events-none select-none"
                    />
                  )}

                  {obj.kind === 'link' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (obj.targetPage !== undefined) onJumpToPage(obj.targetPage);
                        else if (obj.linkUrl) window.open(obj.linkUrl, '_blank', 'noopener,noreferrer');
                      }}
                      className="w-full h-full bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/60 rounded flex items-center justify-center gap-1 text-[10px] text-blue-900 font-semibold px-1"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{obj.text}</span>
                    </button>
                  )}

                  {obj.kind === 'redaction' && (
                    <div
                      className={`w-full h-full flex items-center px-1.5 font-mono text-xs select-none ${
                        obj.redactionApplied
                          ? 'bg-black text-white font-semibold'
                          : 'bg-rose-600/25 border-2 border-rose-600 text-rose-950 font-semibold'
                      }`}
                      title={
                        obj.redactionApplied
                          ? 'Censura aplicada (se quemará permanentemente al exportar)'
                          : 'Marcado para censura (pulsa Aplicar Censura Irreversible en Proteger)'
                      }
                    >
                      <span className="truncate">{obj.overlayLabel || '[CENSURADO]'}</span>
                    </div>
                  )}

                  {obj.kind === 'form-field' && (
                    <div
                      onMouseDown={(e) => e.stopPropagation()}
                      className="w-full h-full flex items-center bg-blue-50/90 border border-blue-500/70 rounded-xs px-1"
                    >
                      {obj.fieldType === 'checkbox' ? (
                        <input
                          type="checkbox"
                          checked={Boolean(obj.fieldValue)}
                          onChange={(e) => onUpdateObject(obj.id, { fieldValue: e.target.checked })}
                          className="w-full h-full accent-app-accent cursor-pointer"
                        />
                      ) : obj.fieldType === 'dropdown' ? (
                        <select
                          value={String(obj.fieldValue || '')}
                          onChange={(e) => onUpdateObject(obj.id, { fieldValue: e.target.value })}
                          className="w-full h-full bg-transparent text-slate-900 text-xs focus:outline-none"
                        >
                          {(obj.fieldOptions || ['Opción A', 'Opción B']).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={String(obj.fieldValue || '')}
                          placeholder={obj.fieldName}
                          onChange={(e) => onUpdateObject(obj.id, { fieldValue: e.target.value })}
                          className="w-full h-full bg-transparent text-slate-900 text-xs focus:outline-none"
                        />
                      )}
                    </div>
                  )}
                </div>

                {/* Quick Delete Handle when selected */}
                {isSelected && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => onDeleteObject(obj.id)}
                    className="absolute -top-3 -right-3 p-1 rounded-full bg-app-danger text-white shadow hover:bg-app-dangerhover"
                    title="Eliminar elemento"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

        {/* Active Drag Selection Box Preview */}
        {dragStart &&
          dragCurrent &&
          activeTool !== 'line' &&
          activeTool !== 'arrow' &&
          activeTool !== 'freehand' && (
            <div
              style={{
                left: `${Math.min(dragStart.x, dragCurrent.x) * 100}%`,
                top: `${Math.min(dragStart.y, dragCurrent.y) * 100}%`,
                width: `${Math.abs(dragCurrent.x - dragStart.x) * 100}%`,
                height: `${Math.abs(dragCurrent.y - dragStart.y) * 100}%`,
              }}
              className={`absolute pointer-events-none border-2 ${
                activeTool === 'redact-area'
                  ? 'border-rose-600 bg-rose-600/20'
                  : activeTool === 'crop' || activeTool === 'snapshot'
                    ? 'border-amber-500 border-dashed bg-amber-400/15'
                    : 'border-[#0071e3] bg-[#0071e3]/10'
              }`}
            />
          )}
        {/* Live Remote P2P Collaborator Laser Cursors */}
        {remoteCursors.map((rc) => (
          <div
            key={rc.peerId}
            style={{
              left: `${rc.x * 100}%`,
              top: `${rc.y * 100}%`,
            }}
            className="absolute pointer-events-none z-40 transition-all duration-75"
          >
            <div
              style={{ backgroundColor: rc.color }}
              className="w-3 h-3 rounded-full ring-2 ring-white shadow-md -translate-x-1/2 -translate-y-1/2"
            />
            <span
              style={{ backgroundColor: rc.color }}
              className="ml-2 -mt-1 inline-block px-1.5 py-0.5 rounded text-xs font-semibold text-white shadow whitespace-nowrap"
            >
              {rc.userName}
            </span>
          </div>
        ))}
      </div>

      {/* Floating Responsive Native Text Block Editor Sheet (Touch & Desktop Friendly!) */}
      {activeEditingBlock && (
        <div
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="floating fixed bottom-[8.5rem] md:bottom-16 inset-x-0 mx-auto w-[94vw] max-w-xl z-[25] rounded-2xl p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-app-accent">Editar texto · página {pageIndex + 1}</span>
            <span className="text-app-muted font-mono">{Math.round(activeEditingBlock.fontSizePt)} pt</span>
          </div>

          <input
            type="text"
            autoFocus
            value={activeEditingBlock.isDeleted ? '' : activeEditingBlock.currentText}
            onChange={(e) =>
              editBlock(activeEditingBlock, {
                currentText: e.target.value,
                isModified: true,
                isDeleted: false,
              })
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') setEditingBlockId(null);
            }}
            className="w-full px-3 py-2 rounded-xl bg-app-card border border-app-border text-sm text-app-text focus:outline-none focus:border-app-accent"
            placeholder="Escribe el nuevo texto..."
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  editBlock(activeEditingBlock, { bold: !activeEditingBlock.bold, isModified: true })
                }
                className={`px-2.5 py-1 rounded-lg border font-semibold ${
                  activeEditingBlock.bold
                    ? 'bg-app-accent text-white border-app-accent'
                    : 'bg-app-card text-app-text border-app-border'
                }`}
              >
                B
              </button>
              <button
                type="button"
                onClick={() =>
                  editBlock(activeEditingBlock, { italic: !activeEditingBlock.italic, isModified: true })
                }
                aria-label="Cursiva"
                aria-pressed={Boolean(activeEditingBlock.italic)}
                className={`px-3 py-1 rounded-lg border font-semibold italic font-serif ${
                  activeEditingBlock.italic
                    ? 'bg-app-accent text-white border-app-accent'
                    : 'bg-app-card text-app-text border-app-border'
                }`}
              >
                I
              </button>
              <button
                type="button"
                onClick={() =>
                  editBlock(activeEditingBlock, {
                    fontSizePt: Math.max(5, Math.round((activeEditingBlock.fontSizePt - 1) * 10) / 10),
                    isModified: true,
                  })
                }
                className="px-2 py-1 rounded-lg bg-app-card border border-app-border text-app-text font-medium"
              >
                A-
              </button>
              <button
                type="button"
                onClick={() =>
                  editBlock(activeEditingBlock, {
                    fontSizePt: Math.min(36, Math.round((activeEditingBlock.fontSizePt + 1) * 10) / 10),
                    isModified: true,
                  })
                }
                className="px-2 py-1 rounded-lg bg-app-card border border-app-border text-app-text font-medium"
              >
                A+
              </button>
              <input
                type="color"
                value={activeEditingBlock.color}
                onChange={(e) =>
                  editBlock(activeEditingBlock, { color: e.target.value, isModified: true })
                }
                className="w-7 h-7 rounded cursor-pointer border border-app-border bg-transparent"
                title="Color del texto"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  editBlock(activeEditingBlock, {
                    currentText: activeEditingBlock.originalText,
                    isModified: false,
                    isDeleted: false,
                  })
                }
                className="px-2.5 py-1 rounded-lg bg-app-card border border-app-border text-app-sec text-xs"
              >
                Restaurar
              </button>
              <button
                type="button"
                onClick={() => {
                  editBlock(activeEditingBlock, { isDeleted: true, isModified: true });
                  setEditingBlockId(null);
                }}
                className="px-2.5 py-1 rounded-lg bg-app-dangersoft text-app-danger font-semibold text-xs"
              >
                Borrar
              </button>
              <button
                type="button"
                onClick={() => setEditingBlockId(null)}
                className="px-3.5 py-1 rounded-lg bg-app-accent hover:bg-app-accenthover text-white font-semibold"
              >
                Listo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
