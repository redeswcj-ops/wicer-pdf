import { NormalizedPoint, ScaleCalibration } from '../types/pdf';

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
