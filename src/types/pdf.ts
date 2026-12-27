export type RibbonTabId =
  | 'home'
  | 'edit'
  | 'comment'
  | 'organize'
  | 'forms'
  | 'protect'
  | 'convert'
  | 'measure'
  | 'ai';

export type ToolId =
  | 'hand'
  | 'select'
  | 'edit-native-text'
  | 'patch-text'
  | 'add-text'
  | 'add-image'
  | 'highlight'
  | 'underline'
  | 'strikeout'
  | 'sticky-note'
  | 'callout'
  | 'freehand'
  | 'eraser'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'ellipse'
  | 'cloud'
  | 'stamp'
  | 'link'
  | 'redact-area'
  | 'signature'
  | 'form-text'
  | 'form-checkbox'
  | 'form-dropdown'
  | 'measure-calibrate'
  | 'measure-distance'
  | 'measure-perimeter'
  | 'measure-area'
  | 'snapshot'
  | 'crop';

export type ReadingFilter = 'normal' | 'dark' | 'sepia' | 'eink' | 'blueprint';

export type UiTheme = 'light' | 'dark' | 'auto';

export interface RecentDocEntry {
  id: string;
  name: string;
  pageCount: number;
  byteLength: number;
  lastOpenedAt: string;
  /** Momento de apertura, para ordenar. Falta en las entradas antiguas. */
  openedAt?: number;
  pdfBytes: Uint8Array;
}

export type LeftPanelId = 'thumbnails' | 'bookmarks' | 'comments' | 'layers' | 'attachments' | 'none';

export type RightPanelId =
  | 'properties'
  | 'ai'
  | 'mindmap'
  | 'tables'
  | 'security'
  | 'pipelines'
  | 'collab'
  | 'none';

export interface NormalizedPoint {
  x: number; // 0..1 relative to page width
  y: number; // 0..1 relative to page height (top-left origin)
}

export type QuarterTurn = 0 | 90 | 180 | 270;

export interface NativeTextBlock {
  id: string;
  pageIndex: number;
  originalText: string;
  currentText: string;
  x: number; // 0..1
  y: number; // 0..1 (top-left)
  width: number; // 0..1
  height: number; // 0..1
  fontSizePt: number;
  fontFamily: 'sans' | 'serif' | 'mono';
  color: string;
  bgColor?: string;
  bold: boolean;
  italic: boolean;
  isModified: boolean;
  isDeleted: boolean;
  /** Giro horario del texto respecto a la página visible; x/y/width/height describen la caja ya girada. */
  rotation?: QuarterTurn;
  /** Distancia de arriba de la caja a la línea donde se apoya el texto, sobre el alto de la caja. */
  baseline?: number;
}

export interface CommentReply {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

export type StampPreset =
  | 'APROBADO'
  | 'CONFIDENCIAL'
  | 'BORRADOR'
  | 'URGENTE'
  | 'PAGADO'
  | 'FIRMAR AQUÍ'
  | 'REVISADO'
  | 'COPIA CONTROLADA';

export interface PdfOverlayObject {
  id: string;
  pageIndex: number;
  kind:
    | 'text'
    | 'image'
    | 'highlight'
    | 'underline'
    | 'strikeout'
    | 'sticky-note'
    | 'callout'
    | 'freehand'
    | 'line'
    | 'arrow'
    | 'rect'
    | 'ellipse'
    | 'cloud'
    | 'stamp'
    | 'link'
    | 'redaction'
    | 'signature'
    | 'form-field'
    | 'measurement';
  x: number; // 0..1
  y: number; // 0..1
  width: number; // 0..1
  height: number; // 0..1
  points?: NormalizedPoint[]; // For freehand, line, arrow, perimeter, area
  /** Giro horario del contenido; x/y/width/height describen la caja ya girada. */
  rotation?: QuarterTurn;
  text?: string;
  color: string;
  fillColor?: string;
  strokeWidth?: number;
  opacity: number;
  fontSize?: number;
  fontFamily?: 'sans' | 'serif' | 'mono' | 'signature';
  bold?: boolean;
  italic?: boolean;
  imageDataUrl?: string;
  // Comments & Collaboration
  author?: string;
  createdAt?: string;
  status?: 'open' | 'accepted' | 'rejected' | 'resolved';
  replies?: CommentReply[];
  // Stamp
  stampPreset?: StampPreset;
  includeTimestamp?: boolean;
  // Link
  linkUrl?: string;
  targetPage?: number;
  // Redaction
  piiType?: string;
  redactionApplied?: boolean;
  overlayLabel?: string;
  // AcroForm Designer
  fieldName?: string;
  fieldType?: 'text' | 'checkbox' | 'dropdown';
  fieldValue?: string | boolean;
  fieldOptions?: string[];
  required?: boolean;
  // AEC Measurement
  measurementKind?: 'distance' | 'perimeter' | 'area';
  measuredLabel?: string;
  // Layer visibility & lock
  layerName?: string;
  visible?: boolean;
  locked?: boolean;
}

export interface ScaleCalibration {
  pixelsPerUnitAtBase: number; // normalized units per real unit
  normalizedDistanceRef: number; // distance in normalized page width units
  realDistanceRef: number;
  unit: 'mm' | 'cm' | 'm' | 'ft' | 'in';
  scaleLabel: string;
}

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  color: string;
  opacity: number;
  fontSize: number;
  rotation: number;
  tiled: boolean;
}

export interface HeaderFooterConfig {
  enabled: boolean;
  headerLeft: string;
  headerCenter: string;
  headerRight: string;
  footerLeft: string;
  footerCenter: string;
  footerRight: string;
  fontSize: number;
  color: string;
}

export interface BatesConfig {
  enabled: boolean;
  prefix: string;
  startNumber: number;
  digits: number;
  suffix: string;
  position: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
}

export interface PdfMetadataInfo {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  creationDate: string;
  modificationDate: string;
}

export interface BookmarkItem {
  id: string;
  title: string;
  pageIndex: number;
  level: number;
}

export interface ExtractedTable {
  id: string;
  pageIndex: number;
  title: string;
  headers: string[];
  rows: string[][];
  /** Bloques de texto que forman la tabla, para no repetirlos al exportar. */
  blockIds?: string[];
}

export interface HistorySnapshot {
  label: string;
  timestamp: string;
  objects: PdfOverlayObject[];
  nativeTextBlocks: NativeTextBlock[];
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  bates: BatesConfig;
  pdfBytes: Uint8Array;
  pageCount: number;
  bookmarks: BookmarkItem[];
  extractedTables: ExtractedTable[];
}

export interface DocumentTab {
  id: string;
  name: string;
  pdfBytes: Uint8Array;
  pageCount: number;
  currentPage: number; // 0-based
  zoom: number;
  viewMode: 'continuous' | 'single' | 'two-page' | 'reflow';
  readingFilter: ReadingFilter;
  bionicReading: boolean;
  nativeTextBlocks: NativeTextBlock[];
  objects: PdfOverlayObject[];
  bookmarks: BookmarkItem[];
  metadata: PdfMetadataInfo;
  scaleCalibration: ScaleCalibration;
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  bates: BatesConfig;
  history: HistorySnapshot[];
  historyIndex: number;
  extractedTables: ExtractedTable[];
  /** Primera página cuyo texto aún no se ha leído; falta cuando ya está todo. */
  textPendingFrom?: number;
  /** Se abrió con contraseña: su contenido descifrado nunca se guarda en el dispositivo. */
  isProtected?: boolean;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: number[]; // 1-based page numbers
  timestamp: string;
}
