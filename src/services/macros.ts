import type { PdfOverlayObject } from '../types/pdf';
import { type TabEdit, addObjects, applyRedactions } from './tabEdits';

/** Acciones de un toque del panel «Automatizar». */

export const anonymize =
  (redactions: PdfOverlayObject[]): TabEdit =>
  (t) => ({
    ...addObjects(...redactions)(applyRedactions(t)),
    watermark: {
      ...t.watermark,
      enabled: true,
      text: 'COPIA ANONIMIZADA RGPD',
      color: '#dc2626',
      opacity: 0.18,
    },
    metadata: {
      ...t.metadata,
      author: 'Anonimizado RGPD',
      creator: 'WICER PDF Zero-Leak',
      producer: 'WICER PDF Zero-Leak',
    },
  });

export const numberCaseFile: TabEdit = (t) => ({
  ...t,
  bates: { ...t.bates, enabled: true, prefix: 'EXP-2026-', startNumber: 1, digits: 6, position: 'top-right' },
  headerFooter: {
    ...t.headerFooter,
    enabled: true,
    footerLeft: 'EXPEDIENTE',
    footerRight: 'Folio {page} de {total} ({date})',
  },
});

export const approve: TabEdit = (t) => ({
  ...addObjects({
    id: `macro-stamp-${Date.now()}`,
    pageIndex: 0,
    kind: 'stamp',
    x: 0.66,
    y: 0.12,
    width: 0.26,
    height: 0.075,
    color: '#059669',
    opacity: 0.95,
    stampPreset: 'APROBADO',
    includeTimestamp: true,
    layerName: 'Sellos',
    visible: true,
  })(t),
  headerFooter: {
    ...t.headerFooter,
    enabled: true,
    footerLeft: 'CONFIDENCIAL - DISTRIBUCIÓN CONTROLADA',
    footerRight: 'Pág. {page}/{total}',
  },
});
