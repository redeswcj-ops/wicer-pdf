import * as pdfjsLib from 'pdfjs-dist';
import { NativeTextBlock } from '../types/pdf';
import { Matrix, applyMatrix, multiply } from './pdfGeometry';

/** Aspecto real del texto de una página: letra y color de cada trozo escrito en ella. */

export type TextLook = Pick<NativeTextBlock, 'fontFamily' | 'bold' | 'italic' | 'color'>;

interface PdfJsFont {
  name?: string;
  bold?: boolean;
  black?: boolean;
  italic?: boolean;
  vertical?: boolean;
  fallbackName?: string;
  fontMatrix?: number[];
}

interface Run {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  color: string;
}

const FALLBACK: TextLook = { fontFamily: 'sans', bold: false, italic: false, color: '#000000' };

function describeFont(font: PdfJsFont | undefined): Omit<TextLook, 'color'> {
  const name = (font?.name ?? '').replace(/^[A-Z]{6}\+/, '');
  const sans = /sans|arial|helvetica|calibri|verdana/i.test(name);
  const mono = font?.fallbackName === 'monospace' || /courier|mono(?!type)|consol|menlo|typewriter/i.test(name);
  const serif =
    font?.fallbackName === 'serif' ||
    /times|serif|georgia|garamond|cambria|palatino|bookman|century|minion|antiqua|cmr\d/i.test(name);
  return {
    fontFamily: mono ? 'mono' : serif && !sans ? 'serif' : 'sans',
    bold: Boolean(font?.bold || font?.black) || /bold|black|heavy|demi|[-,]bd/i.test(name),
    italic: Boolean(font?.italic) || /italic|oblique/i.test(name),
  };
}

/** La fuente llega por separado de las instrucciones; si no llega, se sigue sin ella. */
function loadFont(page: pdfjsLib.PDFPageProxy, id: string): Promise<PdfJsFont | undefined> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 1500);
    page.commonObjs.get(id, (font: PdfJsFont) => {
      clearTimeout(timer);
      resolve(font ?? undefined);
    });
  });
}

const toHex = (args: ArrayLike<number>) =>
  '#' + [args[0], args[1], args[2]].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

interface Glyph {
  width?: number;
  isSpace?: boolean;
}

function collectRuns(
  ops: Pick<Awaited<ReturnType<pdfjsLib.PDFPageProxy['getOperatorList']>>, 'fnArray' | 'argsArray'>,
  fonts: Map<string, PdfJsFont | undefined>
): Run[] {
  const { OPS } = pdfjsLib;
  const runs: Run[] = [];
  const initial = {
    ctm: [1, 0, 0, 1, 0, 0] as Matrix,
    color: '#000000',
    font: undefined as PdfJsFont | undefined,
    size: 1,
    charSpacing: 0,
    wordSpacing: 0,
    hScale: 1,
    leading: 0,
    rise: 0,
  };
  let g = { ...initial };
  const stack: (typeof initial)[] = [];
  let tm: Matrix = [1, 0, 0, 1, 0, 0];
  let x = 0;
  let y = 0;
  let lineX = 0;
  let lineY = 0;
  const move = (dx: number, dy: number) => {
    x = lineX += dx;
    y = lineY += dy;
  };
  const at = () => applyMatrix(multiply(tm, g.ctm), x, y + g.rise);

  for (let i = 0; i < ops.fnArray.length; i++) {
    const args = ops.argsArray[i] ?? [];
    switch (ops.fnArray[i]) {
      case OPS.beginAnnotation:
        return runs;
      case OPS.save:
      case OPS.beginGroup:
        stack.push({ ...g });
        break;
      case OPS.restore:
      case OPS.endGroup:
      case OPS.paintFormXObjectEnd:
        g = stack.pop() ?? g;
        break;
      case OPS.paintFormXObjectBegin:
        stack.push({ ...g });
        if (args[0]) g.ctm = multiply([...args[0]] as Matrix, g.ctm);
        break;
      case OPS.transform:
        g.ctm = multiply([...args] as Matrix, g.ctm);
        break;
      case OPS.setFillRGBColor:
        g.color = toHex(args);
        break;
      case OPS.beginText:
        tm = [1, 0, 0, 1, 0, 0];
        x = y = lineX = lineY = 0;
        break;
      case OPS.setTextMatrix:
        tm = [...(args.length === 1 ? args[0] : args)] as Matrix;
        x = y = lineX = lineY = 0;
        break;
      case OPS.moveText:
        move(args[0], args[1]);
        break;
      case OPS.setLeadingMoveText:
        g.leading = args[1];
        move(args[0], args[1]);
        break;
      case OPS.setLeading:
        g.leading = -args[0];
        break;
      case OPS.nextLine:
        move(0, g.leading);
        break;
      case OPS.setFont:
        g.font = fonts.get(args[0]);
        g.size = args[1];
        break;
      case OPS.setCharSpacing:
        g.charSpacing = args[0];
        break;
      case OPS.setWordSpacing:
        g.wordSpacing = args[0];
        break;
      case OPS.setHScale:
        g.hScale = args[0] / 100;
        break;
      case OPS.setTextRise:
        g.rise = args[0];
        break;
      case OPS.showText: {
        const [x0, y0] = at();
        const unit = g.font?.fontMatrix?.[0] ?? 0.001;
        for (const glyph of args[0] as (Glyph | number | null)[]) {
          if (typeof glyph === 'number') x -= (glyph * g.size * g.hScale) / 1000;
          else if (glyph) {
            const spacing = g.charSpacing + (glyph.isSpace ? g.wordSpacing : 0);
            x += ((glyph.width ?? 0) * unit * g.size + spacing) * g.hScale;
          }
        }
        const [x1, y1] = at();
        runs.push({ x0, y0, x1, y1, color: g.color });
        break;
      }
    }
  }
  return runs;
}

function colorAt(runs: Run[], px: number, py: number): string {
  let best = FALLBACK.color;
  let bestScore = Infinity;
  for (const r of runs) {
    const dx = r.x1 - r.x0;
    const dy = r.y1 - r.y0;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - r.x0) * dx + (py - r.y0) * dy) / len2)) : 0;
    // El final de un trozo suele coincidir con el principio del siguiente: gana el principio.
    const atEnd = t > 0 && (1 - t) * Math.sqrt(len2) < 0.75 ? 1 : 0;
    const score = Math.hypot(px - r.x0 - t * dx, py - r.y0 - t * dy) + atEnd;
    if (score < bestScore) {
      bestScore = score;
      best = r.color;
    }
  }
  return best;
}

/** Devuelve cómo se ve el texto que empieza en un punto del PDF escrito con una fuente dada. */
export async function readTextLooks(
  page: pdfjsLib.PDFPageProxy,
  fontIds: Iterable<string>
): Promise<(fontId: string, x: number, y: number) => TextLook> {
  try {
    const ops = await page.getOperatorList({ annotationMode: pdfjsLib.AnnotationMode.DISABLE });
    const used = new Set(fontIds);
    ops.fnArray.forEach((fn, i) => {
      if (fn === pdfjsLib.OPS.setFont) used.add(ops.argsArray[i][0]);
    });
    const fonts = new Map<string, PdfJsFont | undefined>();
    await Promise.all([...used].map(async (id) => fonts.set(id, await loadFont(page, id))));
    const runs = collectRuns(ops, fonts);
    return (fontId, x, y) => ({ ...describeFont(fonts.get(fontId)), color: colorAt(runs, x, y) });
  } catch {
    return () => FALLBACK;
  }
}
