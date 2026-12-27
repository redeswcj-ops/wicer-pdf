import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { wicerSite } from './build/site';

/** `npm run preview` aplica las mismas cabeceras que Vercel, para probar la CSP antes de publicar. */
const siteHeaders = Object.fromEntries(
  (JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')).headers as Array<{
    source: string;
    headers: Array<{ key: string; value: string }>;
  }>)
    .find((h) => h.source === '/(.*)')!
    .headers.map((h) => [h.key, h.value])
);

export default defineConfig(({ isPreview }) => ({
  // En la vista previa, una dirección que no existe da un 404 real, como en Vercel.
  appType: isPreview ? 'mpa' : 'spa',
  preview: { headers: siteHeaders },
  plugins: [react(), wicerSite()],
  optimizeDeps: {
    include: ['pdfjs-dist'],
  },
  build: {
    chunkSizeWarningLimit: 950,
    rollupOptions: {
      output: {
        manualChunks: {
          'pdf-render': ['pdfjs-dist'],
          'pdf-mutate': ['pdf-lib', '@pdfsmaller/pdf-encrypt'],
          'office-export': ['docx', 'jszip'],
          'ocr-engine': ['tesseract.js'],
          'p2p-webrtc': ['peerjs'],
        },
      },
    },
  },
}));
