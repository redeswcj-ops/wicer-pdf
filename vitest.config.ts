import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { defineConfig } from 'vitest/config';

const resolve = createRequire(import.meta.url).resolve;

// En Node, pdf.js necesita su versión "legacy" y la ruta real del worker.
export default defineConfig({
  plugins: [
    {
      name: 'pdfjs-node',
      enforce: 'pre',
      resolveId: (id) => (id === 'pdfjs-dist/build/pdf.worker.min.mjs?url' ? '\0pdf-worker-url' : null),
      load: (id) =>
        id === '\0pdf-worker-url'
          ? `export default ${JSON.stringify(pathToFileURL(resolve('pdfjs-dist/legacy/build/pdf.worker.min.mjs')).href)}`
          : null,
    },
  ],
  resolve: { alias: [{ find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.mjs' }] },
  test: {
    pool: 'forks', include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'], testTimeout: 30000,
    // Aviso inofensivo: en Node no hay de dónde descargar las fuentes estándar.
    onConsoleLog: (log) => !log.includes('standardFontDataUrl'),
  },
});
