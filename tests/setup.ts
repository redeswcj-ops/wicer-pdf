import { createCanvas, DOMMatrix, ImageData, Path2D } from '@napi-rs/canvas';

// Lo mínimo del navegador que usan los servicios.
Object.assign(globalThis, {
  window: globalThis,
  // Las mismas clases que el lienzo; si no, pdf.js carga otra copia incompatible.
  DOMMatrix,
  ImageData,
  Path2D,
  requestAnimationFrame: (cb: () => void) => setTimeout(cb, 0),
  document: { createElement: () => createCanvas(1, 1) },
});

