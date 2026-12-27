import type { BatesConfig, HeaderFooterConfig, ScaleCalibration, WatermarkConfig } from '../types/pdf';

export const DEFAULT_WATERMARK: WatermarkConfig = {
  enabled: false,
  text: 'CONFIDENCIAL',
  color: '#64748b',
  opacity: 0.22,
  fontSize: 54,
  rotation: 38,
  tiled: false,
};

export const DEFAULT_HEADER_FOOTER: HeaderFooterConfig = {
  enabled: false,
  headerLeft: '',
  headerCenter: '',
  headerRight: '{date}',
  footerLeft: 'WICER PDF',
  footerCenter: '',
  footerRight: 'Página {page} de {total}',
  fontSize: 9,
  color: '#475569',
};

export const DEFAULT_BATES: BatesConfig = {
  enabled: false,
  prefix: 'EXP-2026-',
  startNumber: 1,
  digits: 6,
  suffix: '',
  position: 'top-right',
};

export const DEFAULT_SCALE_1_100: ScaleCalibration = {
  pixelsPerUnitAtBase: (150 / 595.28) / 5,
  normalizedDistanceRef: 150 / 595.28,
  realDistanceRef: 5,
  unit: 'm',
  scaleLabel: 'Escala 1:100',
};
