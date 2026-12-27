import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Plugin } from 'vite';
import { OCR_BASE, OCR_MODEL_VERSION } from '../src/services/ocrAssets';
import { SEO_TOOL_ROUTES, renderToolPage } from './pages';

const resolve = createRequire(import.meta.url).resolve;
const nodeModules = path.resolve(import.meta.dirname, '../node_modules');

const model = (lang: string) => path.join(nodeModules, `@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`);

/** Motor e idiomas del OCR, tomados de los paquetes instalados. */
const OCR_FILES: Record<string, string> = {
  'worker.min.js': resolve('tesseract.js/dist/worker.min.js'),
  'tesseract-core-simd-lstm.wasm.js': resolve('tesseract.js-core/tesseract-core-simd-lstm.wasm.js'),
  'tesseract-core-lstm.wasm.js': resolve('tesseract.js-core/tesseract-core-lstm.wasm.js'),
  'spa.traineddata.gz': model('spa'),
  'eng.traineddata.gz': model('eng'),
};
/** Solo lo usan navegadores muy antiguos; no merece la pena guardarlo por adelantado. */
const OCR_ON_DEMAND = new Set(['tesseract-core-lstm.wasm.js']);

const NOT_CACHED = /^\/(sw\.js|404\.html|_redirects|robots\.txt|sitemap\.xml|og-image\.png|ocr\/.*|.*\.html|.*\.woff)$/;

function listFiles(dir: string, prefix = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listFiles(path.join(dir, e.name), `${prefix}/${e.name}`) : [`${prefix}/${e.name}`]
  );
}

/** OCR servido desde el propio dominio, una página HTML por herramienta y Service Worker con la lista completa. */
export function wicerSite(): Plugin {
  let outDir = 'dist';
  return {
    name: 'wicer-site',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use(OCR_BASE, (req, res, next) => {
        const name = (req.url ?? '').split('?')[0].slice(1);
        if (!Object.hasOwn(OCR_FILES, name)) return next();
        res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        createReadStream(OCR_FILES[name]).pipe(res);
      });
    },
    generateBundle() {
      for (const [name, file] of Object.entries(OCR_FILES)) {
        this.emitFile({ type: 'asset', fileName: `${OCR_BASE.slice(1)}/${name}`, source: readFileSync(file) });
      }
    },
    closeBundle() {
      const indexHtml = readFileSync(path.join(outDir, 'index.html'), 'utf8');
      for (const route of SEO_TOOL_ROUTES) {
        writeFileSync(path.join(outDir, `${route.path.slice(1)}.html`), renderToolPage(indexHtml, route));
      }

      const files = listFiles(outDir).filter((f) => !NOT_CACHED.test(f)).sort();
      const pages = ['/', ...SEO_TOOL_ROUTES.map((r) => r.path)];
      const template = readFileSync(path.resolve(import.meta.dirname, 'sw.js'), 'utf8');
      const hash = createHash('sha256').update(template);
      for (const page of pages) hash.update(readFileSync(path.join(outDir, page === '/' ? 'index.html' : `${page.slice(1)}.html`)));
      for (const f of files) hash.update(f).update(readFileSync(path.join(outDir, f)));

      const values: Record<string, string> = {
        __VERSION__: hash.digest('hex').slice(0, 12),
        __OCR_CACHE__: `wicer-ocr-${OCR_MODEL_VERSION}`,
        __PAGES__: JSON.stringify(pages),
        __FILES__: JSON.stringify(files),
        __OCR_FILES__: JSON.stringify(Object.keys(OCR_FILES).filter((f) => !OCR_ON_DEMAND.has(f)).map((f) => `${OCR_BASE}/${f}`)),
      };
      writeFileSync(path.join(outDir, 'sw.js'), template.replace(/__[A-Z_]+__/g, (key) => values[key] ?? key));
    },
  };
}
