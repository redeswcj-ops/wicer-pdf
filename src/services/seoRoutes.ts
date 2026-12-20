export interface SeoToolRoute {
  path: string;
  toolId: string;
  title: string;
  description: string;
  h1: string;
  subtitle: string;
  ctaLabel: string;
  shortLabel: string;
}

export const SITE_ORIGIN = 'https://pdf.wicer.app';

export const DEFAULT_SEO = {
  path: '/',
  title: 'Editar PDF Gratis Online Sin Límites y 100% Privado | WICER PDF',
  description:
    'Edita texto PDF, une, divide, firma, convierte a Word y Excel, haz OCR en escaneados y protege PDFs con contraseña gratis y sin límites. 100% local en tu navegador.',
};

export const SEO_TOOL_ROUTES: SeoToolRoute[] = [
  {
    path: '/editar-pdf',
    toolId: 'edit-text',
    title: 'Editar Texto PDF Gratis Online Sin Registro | WICER PDF',
    description:
      'Edita textos, cifras y párrafos directamente en tu archivo PDF gratis y sin límites. Sin marcas de agua y sin subir tus documentos a servidores.',
    h1: 'Editar PDF gratis online y 100% privado',
    subtitle:
      'Modifica textos, corrige cifras o añade contenido directamente sobre tu PDF sin marcas de agua y sin subir el archivo a internet.',
    ctaLabel: 'Seleccionar PDF para editar',
    shortLabel: 'Editar PDF',
  },
  {
    path: '/unir-pdf',
    toolId: 'merge',
    title: 'Unir PDF Gratis Online — Juntar Varios PDFs en Uno | WICER PDF',
    description:
      'Une 2 o más archivos PDF en un solo documento al instante, gratis, sin límite de tamaño y sin subir tus archivos a la nube.',
    h1: 'Unir varios PDFs en uno solo al instante',
    subtitle:
      'Selecciona 2 o más archivos PDF desde tu equipo o teléfono y combínalos en un único documento de forma 100% privada.',
    ctaLabel: 'Seleccionar PDFs para unir',
    shortLabel: 'Unir PDF',
  },
  {
    path: '/dividir-pdf',
    toolId: 'split-organize',
    title: 'Dividir y Organizar PDF Gratis Online | WICER PDF',
    description:
      'Separa páginas de un PDF, extrae solo las hojas que necesitas, reordena, rota o elimina páginas gratis directamente en tu navegador.',
    h1: 'Dividir, extraer y organizar páginas PDF',
    subtitle:
      'Extrae páginas sueltas, reordena el documento, rota hojas o elimina las que sobran sin subir tu archivo a ningún servidor.',
    ctaLabel: 'Seleccionar PDF para dividir',
    shortLabel: 'Dividir PDF',
  },
  {
    path: '/pdf-a-word',
    toolId: 'pdf-to-word',
    title: 'Convertir PDF a Word (.docx) Gratis Online | WICER PDF',
    description:
      'Pasa tus archivos PDF a documento editable de Microsoft Word (.docx) en 1 clic, gratis, sin registro y 100% privado.',
    h1: 'Convertir PDF a Word (.docx) en 1 clic',
    subtitle:
      'Transforma tu PDF en un archivo Word editable directamente en tu dispositivo, sin límites ni servidores externos.',
    ctaLabel: 'Seleccionar PDF para pasar a Word',
    shortLabel: 'PDF a Word',
  },
  {
    path: '/pdf-a-excel',
    toolId: 'pdf-to-excel',
    title: 'Convertir PDF a Excel (.xlsx) Gratis Online | WICER PDF',
    description:
      'Extrae tablas y cifras de tus facturas o reportes PDF a hojas de cálculo Excel (.xlsx) gratis y sin subir datos confidenciales a internet.',
    h1: 'Convertir tablas PDF a Excel (.xlsx)',
    subtitle:
      'Detecta y exporta automáticamente las tablas de tus documentos PDF a Excel sin exponer tus datos financieros en la nube.',
    ctaLabel: 'Seleccionar PDF para pasar a Excel',
    shortLabel: 'PDF a Excel',
  },
  {
    path: '/imagenes-a-pdf',
    toolId: 'images-to-pdf',
    title: 'Convertir Imágenes JPG y PNG a PDF Gratis | WICER PDF',
    description:
      'Junta tus fotos JPG o PNG en un solo archivo PDF limpio y ordenado en segundos. Gratis, sin marcas de agua y sin internet.',
    h1: 'Convertir fotos JPG y PNG a PDF',
    subtitle:
      'Selecciona una o varias imágenes desde tu teléfono o PC y genera un PDF limpio al instante.',
    ctaLabel: 'Seleccionar fotos para crear PDF',
    shortLabel: 'Fotos a PDF',
  },
  {
    path: '/pdf-a-imagenes',
    toolId: 'pdf-to-images',
    title: 'Convertir PDF a Imágenes PNG Gratis Online | WICER PDF',
    description:
      'Exporta todas las páginas de tu PDF como imágenes PNG de alta resolución en un archivo ZIP. Gratis y 100% local.',
    h1: 'Convertir páginas PDF a imágenes PNG',
    subtitle:
      'Descarga cada página de tu documento PDF como imagen PNG nítida lista para compartir.',
    ctaLabel: 'Seleccionar PDF para pasar a imágenes',
    shortLabel: 'PDF a Imágenes',
  },
  {
    path: '/ocr-pdf',
    toolId: 'ocr',
    title: 'OCR PDF Gratis — Reconocer Texto en Escaneados | WICER PDF',
    description:
      'Aplica OCR local en español o inglés a PDFs escaneados con 3 niveles de precisión sin alterar el diseño original del documento.',
    h1: 'OCR gratis para PDFs escaneados',
    subtitle:
      'Reconoce el texto de documentos escaneados o facturas en imagen con 3 niveles de potencia, 100% en tu navegador.',
    ctaLabel: 'Seleccionar PDF escaneado para OCR',
    shortLabel: 'OCR PDF',
  },
  {
    path: '/firmar-pdf',
    toolId: 'sign',
    title: 'Firmar PDF Online Gratis (Firma Electrónica) | WICER PDF',
    description:
      'Dibuja, escribe o sube una foto de tu firma y estámpala en cualquier documento PDF gratis, sin registro y 100% privado.',
    h1: 'Firmar documentos PDF gratis online',
    subtitle:
      'Crea tu firma a mano, con estilo caligráfico o desde una foto en papel y colócala exactamente donde necesites.',
    ctaLabel: 'Seleccionar PDF para firmar',
    shortLabel: 'Firmar PDF',
  },
  {
    path: '/proteger-pdf',
    toolId: 'protect',
    title: 'Proteger PDF con Contraseña Gratis (AES-256) | WICER PDF',
    description:
      'Pon contraseña a tus archivos PDF o crea una bóveda cifrada AES-256-GCM directamente en tu navegador sin enviar claves a internet.',
    h1: 'Proteger PDF con contraseña y cifrado AES-256',
    subtitle:
      'Bloquea tus documentos confidenciales con contraseña estándar PDF o cifrado militar AES-256 de forma 100% local.',
    ctaLabel: 'Seleccionar PDF para proteger',
    shortLabel: 'Proteger PDF',
  },
  {
    path: '/censurar-pdf',
    toolId: 'redact',
    title: 'Censurar y Ocultar Datos Privados en PDF Gratis | WICER PDF',
    description:
      'Tacha y elimina de forma permanente cédulas, NIF, cuentas bancarias, correos y teléfonos de un PDF antes de compartirlo.',
    h1: 'Censurar y borrar datos privados en PDF',
    subtitle:
      'Destruye permanentemente información sensible de tus PDFs antes de enviarlos, sin subir el documento a terceros.',
    ctaLabel: 'Seleccionar PDF para censurar',
    shortLabel: 'Censurar PDF',
  },
  {
    path: '/comparar-pdf',
    toolId: 'compare',
    title: 'Comparar Dos PDFs Gratis Online (Ver Diferencias) | WICER PDF',
    description:
      'Compara dos versiones de un contrato o documento PDF para encontrar diferencias visuales y de texto al instante.',
    h1: 'Comparar dos PDFs y detectar diferencias',
    subtitle:
      'Encuentra cambios de texto y diferencias visuales entre dos versiones de un mismo documento de forma privada.',
    ctaLabel: 'Seleccionar primer PDF para comparar',
    shortLabel: 'Comparar PDFs',
  },
];

export function matchSeoRoute(pathname: string): SeoToolRoute | null {
  const clean = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  return SEO_TOOL_ROUTES.find((r) => r.path === clean) || null;
}

export function applySeoHeadForPath(pathname: string): SeoToolRoute | null {
  const route = matchSeoRoute(pathname);
  const title = route ? route.title : DEFAULT_SEO.title;
  const description = route ? route.description : DEFAULT_SEO.description;
  const canonicalUrl = `${SITE_ORIGIN}${route ? route.path : '/'}`;

  document.title = title;

  const setMeta = (selector: string, content: string) => {
    const el = document.querySelector(selector);
    if (el) el.setAttribute('content', content);
  };

  setMeta('meta[name="description"]', description);
  setMeta('meta[property="og:title"]', title);
  setMeta('meta[property="og:description"]', description);
  setMeta('meta[property="og:url"]', canonicalUrl);
  setMeta('meta[name="twitter:title"]', title);
  setMeta('meta[name="twitter:description"]', description);

  const canonicalEl = document.querySelector('link[rel="canonical"]');
  if (canonicalEl) canonicalEl.setAttribute('href', canonicalUrl);

  return route;
}
