import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFObject,
  PDFPage,
  PDFRef,
  PDFStream,
} from 'pdf-lib';
import { QuarterTurn } from '../types/pdf';

export type Matrix = [number, number, number, number, number, number];

/** `a` se aplica primero y luego `b` (convenio de vectores fila de PDF). */
export function multiply(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[1] * b[2],
    a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2],
    a[2] * b[1] + a[3] * b[3],
    a[4] * b[0] + a[5] * b[2] + b[4],
    a[4] * b[1] + a[5] * b[3] + b[5],
  ];
}

export function applyMatrix(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export function invert(m: Matrix): Matrix {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-12;
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ];
}

export interface PageGeometry {
  /** Tamaño de la página tal como se ve (con giro y recorte aplicados). */
  pw: number;
  ph: number;
  rotation: QuarterTurn;
  /** Espacio visible (origen abajo-izquierda, puntos) → espacio de usuario del PDF. */
  toUser: Matrix;
}

export function pageGeometry(page: PDFPage): PageGeometry {
  const m = page.getMediaBox();
  const c = page.getCropBox();
  let x0 = Math.max(m.x, c.x);
  let y0 = Math.max(m.y, c.y);
  let x1 = Math.min(m.x + m.width, c.x + c.width);
  let y1 = Math.min(m.y + m.height, c.y + c.height);
  if (x1 <= x0 || y1 <= y0) [x0, y0, x1, y1] = [m.x, m.y, m.x + m.width, m.y + m.height];
  const cw = x1 - x0;
  const ch = y1 - y0;
  const rotation = ((((page.getRotation().angle % 360) + 360) % 360) as QuarterTurn) || 0;
  switch (rotation) {
    case 90:
      return { pw: ch, ph: cw, rotation, toUser: [0, 1, -1, 0, x1, y0] };
    case 180:
      return { pw: cw, ph: ch, rotation, toUser: [-1, 0, 0, -1, x1, y1] };
    case 270:
      return { pw: ch, ph: cw, rotation, toUser: [0, -1, 1, 0, x0, y1] };
    default:
      return { pw: cw, ph: ch, rotation: 0, toUser: [1, 0, 0, 1, x0, y0] };
  }
}

/** Guarda sin arrastrar objetos huérfanos: lo borrado no debe seguir dentro del archivo. */
export async function saveCompact(doc: PDFDocument): Promise<Uint8Array> {
  await doc.flush();
  const { context } = doc;
  const seen = new Set<PDFRef>();
  const stack: (PDFObject | undefined)[] = [context.trailerInfo.Root, context.trailerInfo.Info];
  while (stack.length) {
    const obj = stack.pop();
    if (obj instanceof PDFRef) {
      if (seen.has(obj)) continue;
      seen.add(obj);
      stack.push(context.lookup(obj));
    } else if (obj instanceof PDFArray) {
      stack.push(...obj.asArray());
    } else if (obj instanceof PDFDict) {
      stack.push(...obj.values());
    } else if (obj instanceof PDFStream) {
      stack.push(...obj.dict.values());
    }
  }
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (!seen.has(ref)) context.delete(ref);
  }
  return doc.save({ updateFieldAppearances: false });
}

/** Copia en la propia página lo que hereda del árbol, para poder moverla sin que cambie. */
export function pinInheritedAttributes(page: PDFPage) {
  for (const key of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) {
    const name = PDFName.of(key);
    const value = page.node.getInheritableAttribute(name);
    if (value && !page.node.has(name)) page.node.set(name, value);
  }
}
