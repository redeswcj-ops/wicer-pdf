import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import '@fontsource/dancing-script/latin-600.css';
import '@fontsource/dancing-script/latin-700.css';
import './index.css';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {
        // Sin Service Worker la app funciona igual, solo que con conexión.
      });

    // Con la app ya guardada, se guarda también el OCR (unos 9 MB) sin estorbar a la carga.
    void navigator.serviceWorker.ready.then((reg) => {
      const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
      if (!connection?.saveData) setTimeout(() => reg.active?.postMessage('prepare-ocr'), 5000);
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
