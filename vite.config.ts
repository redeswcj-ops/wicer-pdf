import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    include: ['pdfjs-dist'],
  },
  build: {
    chunkSizeWarningLimit: 950,
    rollupOptions: {
      output: {
        manualChunks: {
          'pdf-render': ['pdfjs-dist'],
          'pdf-mutate': ['pdf-lib', '@pdfsmaller/pdf-encrypt-lite'],
          'office-export': ['docx', 'xlsx', 'jszip'],
          'ocr-engine': ['tesseract.js'],
          'p2p-webrtc': ['peerjs'],
        },
      },
    },
  },
});
