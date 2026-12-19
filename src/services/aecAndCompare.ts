import { NormalizedPoint, ScaleCalibration } from '../types/pdf';
import { extractAllNativeTextBlocks, loadPdfProxy } from './pdfEngine';

// Default A4 aspect ratio is 1 : 1.4142 (595.28 x 841.89 pt)
const A4_ASPECT_Y = 841.89 / 595.28;

export function normalizedSegmentLength(a: NormalizedPoint, b: NormalizedPoint, pageAspectY = A4_ASPECT_Y): number {
  const dx = b.x - a.x;
  const dy = (b.y - a.y) * pageAspectY;
  return Math.hypot(dx, dy);
}

export function createScaleCalibration(
  a: NormalizedPoint,
  b: NormalizedPoint,
  realDistance: number,
  unit: ScaleCalibration['unit'],
  scaleLabel = 'Calibración Personalizada'
): ScaleCalibration {
  const normDist = Math.max(0.001, normalizedSegmentLength(a, b));
  return {
    pixelsPerUnitAtBase: normDist / Math.max(0.0001, realDistance),
    normalizedDistanceRef: normDist,
    realDistanceRef: realDistance,
    unit,
    scaleLabel,
  };
}

export function measurePolylineRealLength(points: NormalizedPoint[], cal: ScaleCalibration): number {
  if (points.length < 2) return 0;
  let totalNorm = 0;
  for (let i = 0; i < points.length - 1; i++) {
    totalNorm += normalizedSegmentLength(points[i], points[i + 1]);
  }
  return totalNorm / Math.max(0.00001, cal.pixelsPerUnitAtBase);
}

export function measurePolygonRealArea(points: NormalizedPoint[], cal: ScaleCalibration): number {
  if (points.length < 3) return 0;
  // Shoelace formula in calibrated real-world coordinates
  const scaleFactor = 1 / Math.max(0.00001, cal.pixelsPerUnitAtBase);
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const cur = points[i];
    const next = points[(i + 1) % points.length];
    const x1 = cur.x * scaleFactor;
    const y1 = cur.y * A4_ASPECT_Y * scaleFactor;
    const x2 = next.x * scaleFactor;
    const y2 = next.y * A4_ASPECT_Y * scaleFactor;
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

// =========================================================================
// VISUAL & SEMANTIC DOCUMENT DIFF ENGINE (FOXIT / ACROBAT COMPARE PRO)
// =========================================================================

export interface PageDiffReport {
  pageNumber: number;
  changedPixelRatioPct: number;
  imgDataUrlA: string;
  imgDataUrlB: string;
  diffHeatmapUrl: string;
  addedLines: string[];
  removedLines: string[];
}

export async function compareTwoPdfs(
  bytesA: Uint8Array,
  bytesB: Uint8Array
): Promise<PageDiffReport[]> {
  const [proxyA, proxyB] = await Promise.all([loadPdfProxy(bytesA), loadPdfProxy(bytesB)]);
  const [blocksA, blocksB] = await Promise.all([
    extractAllNativeTextBlocks(proxyA),
    extractAllNativeTextBlocks(proxyB),
  ]);

  const maxPages = Math.max(proxyA.numPages, proxyB.numPages);
  const reports: PageDiffReport[] = [];

  for (let p = 0; p < maxPages; p++) {
    const width = 595;
    const height = 842;

    const canvasA = document.createElement('canvas');
    canvasA.width = width;
    canvasA.height = height;
    const ctxA = canvasA.getContext('2d')!;
    ctxA.fillStyle = '#ffffff';
    ctxA.fillRect(0, 0, width, height);

    if (p < proxyA.numPages) {
      const pageA = await proxyA.getPage(p + 1);
      const vpA = pageA.getViewport({ scale: width / pageA.getViewport({ scale: 1 }).width });
      await pageA.render({ canvasContext: ctxA, viewport: vpA }).promise;
    }

    const canvasB = document.createElement('canvas');
    canvasB.width = width;
    canvasB.height = height;
    const ctxB = canvasB.getContext('2d')!;
    ctxB.fillStyle = '#ffffff';
    ctxB.fillRect(0, 0, width, height);

    if (p < proxyB.numPages) {
      const pageB = await proxyB.getPage(p + 1);
      const vpB = pageB.getViewport({ scale: width / pageB.getViewport({ scale: 1 }).width });
      await pageB.render({ canvasContext: ctxB, viewport: vpB }).promise;
    }

    // Compute pixel heatmap diff
    const canvasDiff = document.createElement('canvas');
    canvasDiff.width = width;
    canvasDiff.height = height;
    const ctxDiff = canvasDiff.getContext('2d')!;

    const dataA = ctxA.getImageData(0, 0, width, height);
    const dataB = ctxB.getImageData(0, 0, width, height);
    const out = ctxDiff.createImageData(width, height);

    let changedPixels = 0;
    const totalPixels = width * height;

    for (let i = 0; i < dataA.data.length; i += 4) {
      const dr = Math.abs(dataA.data[i] - dataB.data[i]);
      const dg = Math.abs(dataA.data[i + 1] - dataB.data[i + 1]);
      const db = Math.abs(dataA.data[i + 2] - dataB.data[i + 2]);
      const delta = dr + dg + db;

      if (delta > 45) {
        changedPixels++;
        // Highlight differences vividly in neon crimson/magenta over ghosted B
        const lumA = dataA.data[i] + dataA.data[i + 1] + dataA.data[i + 2];
        const lumB = dataB.data[i] + dataB.data[i + 1] + dataB.data[i + 2];
        if (lumB < lumA) {
          // Ink added in Version B -> Vivid Emerald/Teal
          out.data[i] = 16;
          out.data[i + 1] = 185;
          out.data[i + 2] = 129;
          out.data[i + 3] = 255;
        } else {
          // Ink removed/moved from Version A -> Vivid Rose/Red
          out.data[i] = 239;
          out.data[i + 1] = 68;
          out.data[i + 2] = 68;
          out.data[i + 3] = 255;
        }
      } else {
        // Dim unchanged content to 35% contrast so changes jump out immediately
        out.data[i] = Math.round(255 - (255 - dataB.data[i]) * 0.35);
        out.data[i + 1] = Math.round(255 - (255 - dataB.data[i + 1]) * 0.35);
        out.data[i + 2] = Math.round(255 - (255 - dataB.data[i + 2]) * 0.35);
        out.data[i + 3] = 255;
      }
    }
    ctxDiff.putImageData(out, 0, 0);

    // Semantic text diff on page p
    const linesA = blocksA
      .filter((b) => b.pageIndex === p)
      .map((b) => b.currentText.trim())
      .filter(Boolean);
    const linesB = blocksB
      .filter((b) => b.pageIndex === p)
      .map((b) => b.currentText.trim())
      .filter(Boolean);

    const setA = new Set(linesA);
    const setB = new Set(linesB);

    reports.push({
      pageNumber: p + 1,
      changedPixelRatioPct: Math.round((changedPixels / totalPixels) * 10000) / 100,
      imgDataUrlA: canvasA.toDataURL('image/png'),
      imgDataUrlB: canvasB.toDataURL('image/png'),
      diffHeatmapUrl: canvasDiff.toDataURL('image/png'),
      addedLines: linesB.filter((l) => !setA.has(l)),
      removedLines: linesA.filter((l) => !setB.has(l)),
    });
  }

  return reports;
}
