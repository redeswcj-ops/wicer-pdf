export interface PagePair {
  /** Página (desde 0) en cada documento; falta si solo existe en el otro. */
  a?: number;
  b?: number;
}

/** Por debajo de este parecido, dos páginas no se consideran la misma. */
const MIN_SIMILARITY = 0.3;
/** En documentos muy largos solo se buscan parejas a esta distancia, para no eternizarse. */
const REACH = 100;

/** Qué página de un documento corresponde a cuál del otro, sin cambiar el orden. */
export function alignPages(countA: number, countB: number, similarity: (a: number, b: number) => number): PagePair[] {
  // El principio y el final iguales se emparejan directamente: es lo habitual y ahorra trabajo.
  let start = 0;
  while (start < Math.min(countA, countB) && similarity(start, start) === 1) start++;
  let tail = 0;
  while (tail < Math.min(countA, countB) - start && similarity(countA - 1 - tail, countB - 1 - tail) === 1) tail++;

  const n = countA - start - tail;
  const m = countB - start - tail;
  const reach = Math.abs(n - m) + REACH;
  const cols = m + 1;
  // best[i][j]: el mayor parecido total posible desde la página i de A y la j de B.
  const best = new Float64Array((n + 1) * cols);
  const gain = new Float64Array((n + 1) * cols);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const at = i * cols + j;
      gain[at] = Math.abs(i - j) <= reach ? similarity(start + i, start + j) - MIN_SIMILARITY : -1;
      best[at] = Math.max(best[at + cols], best[at + 1], gain[at] > 0 ? gain[at] + best[at + cols + 1] : 0);
    }
  }

  const pairs: PagePair[] = [];
  for (let k = 0; k < start; k++) pairs.push({ a: k, b: k });

  let onlyA: number[] = [];
  let onlyB: number[] = [];
  const flush = () => {
    if (onlyA.length === onlyB.length) {
      // Mismo número de páginas sueltas en el mismo sitio: se han reescrito, no insertado.
      onlyA.forEach((a, k) => pairs.push({ a, b: onlyB[k] }));
    } else {
      onlyA.forEach((a) => pairs.push({ a }));
      onlyB.forEach((b) => pairs.push({ b }));
    }
    onlyA = [];
    onlyB = [];
  };
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    const at = i * cols + j;
    if (i < n && j < m && gain[at] > 0 && best[at] === gain[at] + best[at + cols + 1]) {
      flush();
      pairs.push({ a: start + i++, b: start + j++ });
    } else if (j >= m || (i < n && best[at] === best[at + cols])) {
      onlyA.push(start + i++);
    } else {
      onlyB.push(start + j++);
    }
  }
  flush();

  for (let k = tail; k > 0; k--) pairs.push({ a: countA - k, b: countB - k });
  return pairs;
}
