export interface PageLine {
  text: string;
  /** Sitio que ocupa en la página, de 0 a 1. */
  box?: { x: number; y: number; width: number; height: number };
}

/** Parte de la página, arriba y abajo, donde se busca el número. */
const MARGIN = 0.12;
const ALONE = /^([-–—·|\s]*)(\d{1,4})(?:(\s*(?:\/|de|of)\s*)(\d{1,4}))?([-–—·|\s]*)$/i;
const LABELLED = /^(.*\b(?:p[aá]gina|page|p[aá]g\.?|hoja)\s*)(\d{1,4})(?:(\s*(?:\/|de|of)\s*)(\d{1,4}))?(?!\d)(.*)$/i;

interface PageNumber {
  page: number;
  total?: number;
  /** Lo que acompaña al número. */
  rest: string;
}

function readPageNumber({ text, box }: PageLine): PageNumber | null {
  if (!box || (box.y + box.height > MARGIN && box.y < 1 - MARGIN)) return null;
  const m = ALONE.exec(text) ?? LABELLED.exec(text);
  if (!m) return null;
  return { page: Number(m[2]), ...(m[4] ? { total: Number(m[4]) } : {}), rest: `${m[1]}#${m[3] ?? ''}#${m[5]}` };
}

export function withoutPageNumber(line: PageLine): string {
  const found = readPageNumber(line);
  return found ? found.rest.replace(/#/g, '').replace(/[-–—·|\s]+/g, ' ').trim() : line.text;
}

/** Es el mismo pie o encabezado, y su número se ha movido justo lo que se ha movido la página. */
export function isRenumbered(a: PageLine, b: PageLine, shift: { page: number; total: number }): boolean {
  if (a.text === b.text) return false;
  const na = readPageNumber(a);
  const nb = readPageNumber(b);
  if (!na || !nb || na.rest !== nb.rest || nb.page - na.page !== shift.page) return false;
  return na.total === undefined || nb.total === undefined ? na.total === nb.total : nb.total - na.total === shift.total;
}
