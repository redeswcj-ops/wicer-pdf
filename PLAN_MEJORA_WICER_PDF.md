# WICER PDF: auditoría y plan de mejora

Fecha: 27-12-2026. Versión auditada: `198effc`. No se ha modificado código.

**Cómo leerlo:** ✅ = reproducido ejecutando la app o sus funciones. 🔎 = visto en el código o en la web publicada, sin reproducir el fallo.

No se ha probado: OCR real, sala P2P entre dos equipos, instalación PWA, uso sin conexión, móvil físico ni PDF grandes. Varios componentes de interfaz se revisaron en pantalla y por búsquedas, no línea a línea.

## 1. Hallazgos

### Críticos: pérdida de trabajo o fuga de datos

| # | Problema | Estado |
|---|---|---|
| C1 | Eliminar una página borra las correcciones de texto hechas en las demás. Mover, rotar, insertar y fusionar usan la misma función. | ✅ eliminar / 🔎 resto |
| C2 | Deshacer no recupera una página eliminada, aunque el botón parece funcionar. | ✅ |
| C3 | Las anotaciones, firmas y censuras no se recolocan al eliminar o mover páginas: pueden quedar en otra página. | 🔎 |
| C4 | Un PDF con contraseña se abre, pero no se puede exportar. El error no se muestra y la pestaña desaparece al recargar. | ✅ |
| C5 | Los datos censurados siguen en las exportaciones a Markdown y HTML. Word y Excel usan la misma fuente de texto, y el ZIP de imágenes sale del PDF original. | ✅ Markdown y HTML / 🔎 resto |
| C6 | Al corregir o borrar texto, el original queda debajo y se puede copiar o extraer del PDF. | ✅ |
| C7 | «PDF con contraseña» usa RC4 de 128 bits, un cifrado obsoleto, dentro de una pantalla titulada AES-256. La bóveda y la cápsula sí usan AES-256-GCM. | ✅ |

La censura exportada a **PDF** sí eliminó el dato en la prueba.

### Altos

| # | Problema | Estado |
|---|---|---|
| A1 | En páginas rotadas, el texto editado aparece en otro lugar. En páginas recortadas no apareció al releer el PDF. | ✅ |
| A2 | El autoguardado reescribe todos los PDF en cada cambio, ignora los errores de espacio y dos ventanas pueden pisarse. | 🔎 |
| A3 | Los archivos `.aes256` abiertos quedan descifrados en el navegador, en la bóveda local y en recientes. | 🔎 |
| A4 | El OCR descarga motor e idiomas de servidores externos, y la portada pide fuentes a Google. No se envían los PDF, pero hay peticiones a terceros. | ✅ fuentes / 🔎 OCR |
| A5 | Los tres niveles de OCR comparten la misma caché de idioma: tras usar uno, los otros probablemente reutilizan ese modelo. | 🔎 |
| A6 | La sala P2P acepta a cualquiera con el código, que se genera con un azar no seguro, y no valida los mensajes. | 🔎 |
| A7 | El «sello criptográfico» no se puede verificar: la clave se descarta y siempre dice «verificado». | 🔎 |
| A8 | La primera visita no guarda toda la app para usarla sin conexión. | 🔎 |

### Medios

- ✅ Markdown a PDF corta las líneas largas y pierde texto.
- ✅ Soltar una imagen WebP falla.
- ✅ El detector de importes no reconoce «100 €».
- 🔎 Al exportar a Word, las tablas salen duplicadas.
- 🔎 Los recientes no salen por fecha y crecen sin límite.
- 🔎 La web publicada entrega el mismo título y la misma dirección canónica en `/unir-pdf` que en la portada, hasta que carga el JavaScript.
- 🔎 Las direcciones inexistentes, también las de archivos, responden 200 con la portada.
- 🔎 Faltan CSP y protección contra iframes, e iconos PNG para iPhone.
- 🔎 Quedan restos de API Key, Netlify, Electron y el generador de demo. La interfaz no pide claves.
- 🔎 `xlsx` tiene una vulnerabilidad alta sin arreglo en npm. En el código revisado solo se usa para escribir, lo que reduce el riesgo.
- 🔎 No hay pruebas automáticas y `App.tsx` tiene 2.305 líneas.

### Interfaz

- El editor muestra tres filas de controles, y a 1440 px las herramientas se cortan por la derecha.
- Hay tres controles de zoom a la vez y dos selectores de tema en la portada.
- Insignias PRO, NUEVO, IA, WASM y SMART compiten por la atención. «PRO» contradice que todo sea gratis.
- Conviven unas 13 familias de color y 7 radios de esquina.
- Hay 110 usos de texto de entre 9 y 11 px.
- En móvil, 27 de 38 controles miden menos de 44 px, y al reabrir un documento conserva el zoom de escritorio y se corta.
- En el tema oscuro, varios textos y las insignias se leen mal.
- Las contraseñas se piden con el cuadro básico del navegador.

## 2. Plan de corrección

### Fase 1. Proteger el trabajo y los datos
1. Incluir el PDF en el historial para que Deshacer recupere páginas (C2).
2. Conservar y recolocar textos, objetos y marcadores en toda operación de página (C1, C3).
3. Descifrar de verdad los PDF con contraseña al abrirlos y mostrar siempre los errores (C4).
4. Aplicar las censuras en todos los formatos de salida (C5).
5. Eliminar de verdad el texto sustituido. Si una página no lo permite, avisar y ofrecer convertirla en imagen (C6).
6. Pasar a AES-256 estándar para PDF, comprobado en Acrobat y Chrome. Hasta entonces, corregir el texto de la pantalla (C7).
7. Añadir pruebas automáticas de cada caso.

**Terminada cuando:** todos los casos críticos tienen una prueba que antes fallaba y ahora pasa.

**Estado (27/12/2026):** implementada y publicada. `npm test`: 19 de 19. El PDF con AES-256 se abre en Chrome y Poppler; falta comprobarlo en Acrobat. Los fallos se reprodujeron en la auditoría, pero las pruebas no se han ejecutado contra el código antiguo.

### Fase 2. Rediseño estilo Apple
Detalle en el apartado 3.

**Estado (27/12/2026):** implementada y publicada. `npm test`: 19 de 19 y `npm run build` correcto. Revisada en el navegador a 1440 y 375 px, en claro y oscuro (contraste AA en las pantallas medidas). El cuadro de contraseña ya es propio y la oculta. Sin probar: un teléfono real, la comparación de documentos y la sala en equipo.

### Fase 3. Precisión y conversiones
- Coordenadas correctas en páginas rotadas y recortadas (A1).
- Conservar mejor fuente, color y grosor al editar.
- Arreglar tablas de Word, Markdown largo, WebP/HEIC, importes y recientes.
- Autoguardado por documento, con aviso de falta de espacio (A2), y opción de no guardar archivos cifrados (A3).
- Abrir documentos grandes por partes.

**Estado (27/12/2026):** implementada y publicada. `npm test`: 43 de 43 y `npm run build` correcto. Probado en el navegador: PDF de 300 páginas (visible en 1 s, texto completo en 3 s), recarga, dos ventanas, aviso de falta de espacio, imágenes WebP, borrar una página durante la lectura y exportar. Vista de 375 px revisada en la portada y el panel de páginas. Sin probar: un archivo HEIC real (Chrome no suele poder leerlos; Safari sí), los Word y Excel exportados abiertos en Office, y un teléfono real.

### Fase 4. Privacidad, sin conexión y SEO
- Servir fuentes y OCR desde `pdf.wicer.app`, con caché separada por nivel (A4, A5).
- Preparar la app completa para uso sin conexión (A8).
- Sala P2P con código seguro y aprobación del anfitrión (A6).
- Convertir el sello en una huella SHA-256 descrita como tal (A7).
- HTML propio para cada una de las 12 rutas, error 404 real y CSP.

**Estado (27/12/2026):** implementada y publicada. `npm test`: 60 de 60 y `npm run build` correcto. Probado en Edge: ninguna petición externa al abrir, firmar y exportar; con el servidor apagado, la app abre y el OCR lee en los tres niveles; sala con tres participantes (permiso, chat, edición simultánea, deshacer, quitar y cerrar), uno de ellos en otro navegador del mismo equipo y a 375 px; huella correcta y detección de un archivo cambiado. «Máxima precisión» usa ahora el modelo compacto en vez del completo (unos 12 MB por idioma). Corregido de paso: la firma y las imágenes salían deformadas en el PDF exportado, y la nube tapaba el texto en pantalla. Sin probar: la página 404 y las cabeceras en Vercel, la sala entre redes distintas y un teléfono real.

### Fase 5. Limpieza
- Dividir `App.tsx` y borrar restos de API Key, Netlify, Electron y demo.
- Sustituir `xlsx` y añadir linter.

**Estado (27/12/2026):** implementada y publicada. `App.tsx` pasa de 2104 a 472 líneas; borrados los restos de API Key, Netlify, Electron y demo; Excel se genera con código propio y `xlsx` está desinstalado; `npm run lint` sin avisos. `npm test`: 71 de 71 y `npm run build` correcto. Probado en Edge, en escritorio y a 375 px. Corregido de paso: un bucle que podía bloquear la app en el móvil y no dejaba ampliar la página, y la censura automática, que dejaba a la vista la primera letra del NIF. Pendiente: tres avisos de `npm audit` (dos críticos) en las herramientas de prueba, que no llegan a la app y exigen pasar a vitest 5.

## 3. Rediseño estilo Apple

**Idea:** el documento es el protagonista. Los controles aparecen cuando hacen falta.

### Base visual

| Elemento | Propuesta |
|---|---|
| Fondo claro | `#F5F5F7`, con superficies blancas |
| Fondo oscuro | `#1C1C1E` y `#2C2C2E`, sin tono azulado |
| Texto | `#1D1D1F` principal, `#6E6E73` secundario |
| Acento | Un solo azul, `#0071E3`. Rojo solo para acciones destructivas |
| Tipografía | La del sistema: San Francisco en Apple y Segoe UI en Windows. Mínimo 12 px |
| Esquinas | 8 px en controles, 12 px en tarjetas, 18 px en ventanas |
| Profundidad | Barras translúcidas, bordes finos y sombras suaves |
| Movimiento | 150–250 ms, respetando «reducir movimiento» |

Temas: Claro, Oscuro y Automático. «Crema» pasaría a los filtros de lectura del papel.

### Portada
- Título grande, un botón principal y una zona amplia para soltar archivos.
- Las 17 herramientas en una cuadrícula limpia, con iconos de un solo estilo y sin insignias.
- Recientes con miniatura. Se mantienen buscador, filtros y las 12 rutas SEO.

### Editor
- **Una sola barra:** archivo a la izquierda, modos en el centro (Ver, Editar, Comentar, Firmar, Páginas, Más) y Exportar a la derecha.
- Barra flotante con las herramientas del modo activo.
- Panel derecho de propiedades solo al seleccionar algo.
- Un único control de zoom. Funciones avanzadas en «Más» y en `Ctrl+K`.

### Móvil
- Documento ajustado al ancho al abrir.
- Barra inferior con 5 acciones, paneles deslizantes desde abajo y botones de al menos 44 px.

### Accesibilidad
- Contraste AA, foco visible, uso con teclado y nombre en todos los botones.
- Ventanas propias para contraseñas, enlaces y marcadores.

**Orden:** colores y componentes → portada → editor → ventanas y paneles → móvil.

## 4. Publicación

Cada fase se entrega por separado, con `npm run build` y revisión en escritorio y móvil. No se hace push a `main` sin autorización.
