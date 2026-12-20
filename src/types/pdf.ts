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

export type UiTheme = 'daylight' | 'sand' | 'twilight';

export interface RecentDocEntry {
  id: string;
  name: string;
  pageCount: number;
  byteLength: number;
  lastOpenedAt: string;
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

export interface CryptoSealInfo {
  sealedAt: string;
  signerName: string;
  signerRole: string;
  sha256Hash: string;
  publicKeyFingerprint: string;
  signatureHex: string;
  verified: boolean;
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
}

export interface HistorySnapshot {
  label: string;
  timestamp: string;
  objects: PdfOverlayObject[];
  nativeTextBlocks: NativeTextBlock[];
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  bates: BatesConfig;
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
  cryptoSeal?: CryptoSealInfo;
  history: HistorySnapshot[];
  historyIndex: number;
  extractedTables: ExtractedTable[];
}

export interface AiConfig {
  provider: 'local-heuristic' | 'ollama' | 'gemini' | 'openai';
  endpoint: string;
  apiKey: string;
  model: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: number[]; // 1-based page numbers
  timestamp: string;
}
