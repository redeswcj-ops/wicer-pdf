import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export async function generateTemplatePdf(
  template: 'blank' | 'invoice' | 'nda' | 'grid'
): Promise<{ name: string; bytes: Uint8Array }> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const page = pdfDoc.addPage([595.28, 841.89]);

  if (template === 'blank') {
    pdfDoc.setTitle('Documento en Blanco');
    return { name: 'Nuevo_Documento.pdf', bytes: await pdfDoc.save() };
  }

  if (template === 'grid') {
    pdfDoc.setTitle('Cuadricula Tecnica de Ingenieria');
    for (let x = 30; x <= 565; x += 20) {
      page.drawLine({ start: { x, y: 30 }, end: { x, y: 810 }, thickness: 0.4, color: rgb(0.84, 0.9, 0.97) });
    }
    for (let y = 30; y <= 810; y += 20) {
      page.drawLine({ start: { x: 30, y }, end: { x: 565, y }, thickness: 0.4, color: rgb(0.84, 0.9, 0.97) });
    }
    page.drawText('HOJA TECNICA DE INGENIERIA / NOTAS', {
      x: 35,
      y: 818,
      size: 10,
      font: bold,
      color: rgb(0.2, 0.35, 0.6),
    });
    return { name: 'Cuadricula_Ingenieria.pdf', bytes: await pdfDoc.save() };
  }

  if (template === 'invoice') {
    pdfDoc.setTitle('Factura Comercial');
    page.drawRectangle({ x: 0, y: 760, width: 595.28, height: 82, color: rgb(0.09, 0.15, 0.3) });
    page.drawText('FACTURA COMERCIAL / INVOICE', { x: 42, y: 798, size: 18, font: bold, color: rgb(1, 1, 1) });
    page.drawText('Factura N: FAC-2026-001   |   Fecha: 19/12/2026', {
      x: 42,
      y: 775,
      size: 10,
      font,
      color: rgb(0.8, 0.86, 1),
    });
    page.drawText('EMISOR: Tu Empresa S.L. - NIF B12345678', { x: 42, y: 715, size: 11, font: bold });
    page.drawText('CLIENTE: Cliente Corporativo S.A. - NIF A87654321', { x: 42, y: 690, size: 11, font });

    const headers = ['Concepto', 'Cantidad', 'Precio_Unitario', 'Subtotal_EUR'];
    const cols = [45, 310, 395, 495];
    page.drawRectangle({ x: 40, y: 632, width: 515, height: 24, color: rgb(0.15, 0.25, 0.48) });
    headers.forEach((h, i) => page.drawText(h, { x: cols[i], y: 640, size: 10, font: bold, color: rgb(1, 1, 1) }));

    const items = [
      ['Consultoria Estrategica & Arquitectura Cloud', '1', '3200.00', '3200.00'],
      ['Despliegue Plataforma Documental Privada', '1', '1850.00', '1850.00'],
      ['Soporte Tecnico Especializado (Anual)', '12', '150.00', '1800.00'],
    ];
    let y = 608;
    for (const row of items) {
      row.forEach((c, i) => page.drawText(c, { x: cols[i], y, size: 10, font }));
      y -= 26;
    }
    page.drawText('BASE IMPONIBLE: 6.850,00 EUR   |   IVA (21%): 1.438,50 EUR   |   TOTAL: 8.288,50 EUR', {
      x: 85,
      y: 495,
      size: 10.5,
      font: bold,
      color: rgb(0.1, 0.2, 0.45),
    });
    return { name: 'Plantilla_Factura_2026.pdf', bytes: await pdfDoc.save() };
  }

  // NDA Template
  pdfDoc.setTitle('Acuerdo de Confidencialidad (NDA)');
  page.drawText('ACUERDO DE CONFIDENCIALIDAD Y NO DIVULGACION (NDA)', {
    x: 42,
    y: 785,
    size: 14,
    font: bold,
    color: rgb(0.1, 0.16, 0.32),
  });
  const ndaLines = [
    '1. DEFINICION DE INFORMACION CONFIDENCIAL: Incluye secretos comerciales, codigo fuente, algoritmos,',
    '   listas de clientes, proyecciones financieras y documentacion tecnica intercambiada entre las partes.',
    '2. OBLIGACIONES: La Parte Receptora mantendra estricto secreto durante un plazo minimo de cinco (5) anos',
    '   y aplicara cifrado extremo y controles de acceso equivalentes a sus propios activos criticos.',
    '3. DEVOLUCION O DESTRUCCION: A requerimiento de la Parte Reveladora, toda copia sera destruida de forma',
    '   certificada e irreversible.',
  ];
  let ny = 740;
  for (const l of ndaLines) {
    page.drawText(l, { x: 42, y: ny, size: 10.5, font, color: rgb(0.18, 0.2, 0.25) });
    ny -= 22;
  }
  page.drawLine({ start: { x: 50, y: 200 }, end: { x: 240, y: 200 }, thickness: 1 });
  page.drawText('Firma Parte Reveladora', { x: 80, y: 182, size: 10, font: bold });
  page.drawLine({ start: { x: 340, y: 200 }, end: { x: 530, y: 200 }, thickness: 1 });
  page.drawText('Firma Parte Receptora', { x: 375, y: 182, size: 10, font: bold });
  return { name: 'Acuerdo_NDA_2026.pdf', bytes: await pdfDoc.save() };
}
