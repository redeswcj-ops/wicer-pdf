# WICER PDF — Más allá de Foxit PDF Editor & Adobe Acrobat

Suite documental profesional multiplataforma (**web + aplicación instalable (PWA) + modo local**) con procesamiento **100% Local Zero-Cloud** en el navegador (WebAssembly + WebCrypto + Canvas + Mutación Binaria PDF).

## Ejecución Rápida

```bash
npm install
npm run dev
```

Abre la URL local mostrada en consola (por defecto `http://localhost:5173`). Arrastra cualquier PDF o imagen desde tu ordenador, o parte de una plantilla de la portada.

En Windows, `Iniciar_WICER_PDF_Local.bat` abre la última versión compilada con `npm run build`.

## Comprobaciones

```bash
npm run lint    # revisión del código
npm test        # pruebas automáticas
npm run build   # versión final, en dist/
```

Cada `git push origin main` publica en Vercel (<https://pdf.wicer.app>).

## Visitas

`public/visits.js` cuenta las visitas con Cloudflare Web Analytics, sin cookies y sin acceso a los documentos. Es la única petición externa al abrir la app. No cuenta la copia local, las direcciones de prueba, los enlaces a salas (`?room=`) ni los dispositivos marcados al abrir <https://wicer.app/?no-contarme> (para quitar la marca: <https://wicer.app/?contarme>).

---

## Matriz de Capacidades Implementadas

### 1. Paridad con Foxit PDF Editor Pro & Adobe Acrobat Pro
- **Interfaz Ribbon Multi-Pestaña**: Abre múltiples documentos simultáneamente con pestañas contextuales (*Inicio, Editar, Comentar, Organizar, Formularios, Proteger y Firmar, Convertir y OCR, Medir / AEC, IA & Más Allá*) y Paleta de Comandos (`Ctrl+K`).
- **Edición Directa de Texto PDF Nativo**: Haz clic en cualquier frase existente del PDF para reescribirla, cambiar su tamaño, negrita o eliminarla directamente del flujo visual y binario exportado.
- **Anotaciones y Colaboración**: Resaltado, subrayado, tachado, notas adhesivas con hilo de respuestas y estados de revisión (*Abierto, Aceptado, Rechazado, Resuelto*), llamadas (*callouts*), lápiz libre, vectores, nube de revisión AEC y **Sellos Dinámicos** con marca de fecha automática.
- **Organización Avanzada de Páginas**: Miniaturas laterales, Organizador Visual en cuadrícula, reordenación, rotación, inserción, fusión de múltiples PDFs (*Merge*), extracción y división (*Split*), recorte de página (*Crop*), **Marca de Agua**, **Encabezados y Pies Dinámicos** (`{page}`, `{total}`, `{date}`) y **Numeración Legal Bates**.
- **Diseñador y Rellenador AcroForms**: Creación y edición de campos de texto, casillas de verificación y listas desplegables, **Auto-Detección de Campos** sobre PDFs planos y opción de **Aplanado (Flatten)**.
- **Seguridad, Censura Real y Firma Electrónica (eSign)**:
  - **Estudio eSign**: Firma manuscrita suave, firma caligráfica o subida de foto de firma en papel con **eliminación automática de fondo blanco**.
  - **Auto-Censura Inteligente PII (RGPD)**: Detecta NIF/DNI/CIF, IBAN, tarjetas bancarias, emails y teléfonos, y permite quemar la censura de forma **irreversible en píxeles** eliminando el texto subyacente.
  - **Sanitizador de Metadatos** e inspector interno.
- **Conversión Universal & OCR Local**:
  - **OCR WebAssembly (`Tesseract.js`)** bilingüe Español/Inglés con inyección directa de capa de texto editable.
  - Exportación real a **Microsoft Word (`.docx`)**, **Microsoft Excel (`.xlsx`)**, **Imágenes de Alta Resolución (`.zip`)**, **Markdown (`.md`)** y **HTML (`.html`)**.
  - Creación de PDF desde álbum de imágenes o desde Markdown.
- **Ingeniería AEC y Comparación de Versiones**:
  - **Medición Calibrada a Escala**: Calibración por 2 puntos o escala `1:100`, medición de **Distancia**, **Perímetro** y **Área Poligonal (`m²`)**.
  - **Diff Visual & Semántico**: Mapa de calor píxel a píxel + vista lado a lado + detección de cláusulas y cifras añadidas o eliminadas entre dos versiones PDF.

### 2. Innovaciones Más Allá de Foxit y Adobe
- **Asistente del documento, sin conexión**: Resumen, aviso de cláusulas de riesgo legal y preguntas con citas clicables `[Pág. X]`. Funciona en el dispositivo, sin claves ni servicios externos.
- **Mapa Mental / Grafo de Conocimiento Interactivo**: Genera automáticamente la estructura visual del documento con importes, tablas y alertas conectadas a cada página y exportable a `.svg`.
- **Extractor de Tablas en Vivo + Gráficos Integrados**: Reconstruye tablas del PDF en una hoja de cálculo editable dentro del editor y dibuja gráficos estadísticos interactivos antes de exportar a `.xlsx`.
- **Ergonomía Cognitiva**: **Modo Lectura Líquida con Enfoque Biónico**, **Lector Rápido RSVP (hasta 750 PPM)**, lectura por voz TTS y filtros ópticos inteligentes (*Modo Noche, Papel Sepia, Tinta Electrónica E-Ink y Plano Blueprint*).
- **Huella del archivo (SHA-256)**: Permite comprobar más tarde si un documento ha cambiado.
- **Cifrado con Contraseña Estándar PDF & Cápsulas AES-256-GCM**:
  - Exportación como **PDF protegido con contraseña y permisos granulares** (impresión, copia, edición, comentarios) compatible con Adobe Reader, Foxit y navegadores.
      - Exportación como **Bóveda binaria `.pdf.aes256`** (reabrible arrastrándola a WICER PDF) o **Cápsula HTML auto-descifrable Zero-Server** con **NIST AES-256-GCM + PBKDF2 (250.000 iteraciones SHA-256)**.
- **Colaboración en Tiempo Real P2P Sin Servidor Central (`WebRTC` + `BroadcastChannel`)**:
  - Salas en vivo con transferencia automática del PDF punto a punto, **cursores láser remotos con nombre**, sincronización de anotaciones/ediciones nativas, modo presentador y chat integrado.
- **PWA Instalable Offline & Bóveda `IndexedDB`**:
  - Instalable como aplicación de escritorio/móvil nativa (`manifest.webmanifest` + Service Worker `sw.js`) con autoguardado persistente automático de pestañas y ediciones en `IndexedDB`.
- **Macro-Pipelines en 1 Clic**: Automatiza flujos completos (*Blindaje Integral RGPD*, *Dossier Judicial Bates + Hash*, *Cierre Ejecutivo*).
