import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export function sanitizeWinAnsi(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/[^\x20-\x7E\xA0-\xFF\n\r\t]/g, '');
}

export async function generateDemoCorporatePdf(variant: 'v1' | 'v2' = 'v1'): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(
    variant === 'v1'
      ? 'Contrato Marco & Dossier Técnico NexaCorp 2026 (v1.0)'
      : 'Contrato Marco & Dossier Técnico NexaCorp 2026 (v2.0 Revisado)'
  );
  pdfDoc.setAuthor('Dirección Jurídica y Financiera - NexaCorp Iberia S.L.');
  pdfDoc.setSubject('Contrato Cloud, Informe Financiero, Plano I+D y Formulario');
  pdfDoc.setKeywords(['contrato', 'confidencial', 'finanzas', 'plano', 'AEC', 'formulario', 'PII']);
  pdfDoc.setCreator('WICER PDF');
  pdfDoc.setProducer('WICER PDF Local Engine');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

  // =========================================================================
  // PAGE 1: LEGAL CONTRACT & PII SAMPLE
  // =========================================================================
  const p1 = pdfDoc.addPage([595.28, 841.89]); // A4
  p1.drawRectangle({ x: 0, y: 780, width: 595.28, height: 61.89, color: rgb(0.08, 0.12, 0.24) });
  p1.drawText('NEXACORP IBERIA S.L. - DOSSIER CORPORATIVO & CONTRATO MARCO', {
    x: 42,
    y: 806,
    size: 13,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  p1.drawText(
    variant === 'v1' ? 'Referencia: NXC-2026-089 | Version 1.0' : 'Referencia: NXC-2026-089 | Version 2.0 MODIFICADA',
    {
      x: 42,
      y: 790,
      size: 9,
      font: fontRegular,
      color: rgb(0.75, 0.82, 0.98),
    }
  );

  p1.drawText('1. OBJETO DEL CONTRATO Y PARTES INTERVINIENTES', {
    x: 42,
    y: 742,
    size: 12,
    font: fontBold,
    color: rgb(0.1, 0.18, 0.38),
  });

  const amountStr = variant === 'v1' ? '148.500,00 EUR' : '192.000,00 EUR';
  const linesP1 = [
    'En Madrid, a 19 de diciembre de 2026, reunidos de una parte NEXACORP IBERIA S.L., representada por',
    'D. Alejandro Mendoza Ruiz con NIF 48291034-Z, correo electronico legal.director@nexacorp.es y',
    'telefono directo +34 612 894 301, y de otra parte el Proveedor Tecnologico Homologado.',
    '',
    `El presupuesto anual aprobado asciende a ${amountStr} impuestos excluidos, liquidables mediante`,
    'transferencia a la cuenta IBAN ES91 2100 0418 4502 0005 1332 o tarjeta corporativa de respaldo',
    'numero 4532 8910 3412 8891 asignada al departamento de compras.',
  ];

  let curY = 720;
  for (const line of linesP1) {
    if (line) {
      p1.drawText(sanitizeWinAnsi(line), {
        x: 42,
        y: curY,
        size: 10,
        font: fontRegular,
        color: rgb(0.15, 0.18, 0.22),
      });
    }
    curY -= 16;
  }

  p1.drawText('2. CONFIDENCIALIDAD, SEGURIDAD Y TRATAMIENTO DE DATOS', {
    x: 42,
    y: 590,
    size: 12,
    font: fontBold,
    color: rgb(0.1, 0.18, 0.38),
  });

  const linesConf = [
    'Toda la documentacion tecnica, planos arquitectonicos y metricas financieras contenidas en este',
    'documento tienen caracter ESTRICTAMENTE CONFIDENCIAL. Queda prohibida su subida a servidores cloud',
    'externos no auditados conforme al Reglamento General de Proteccion de Datos (RGPD / ENS Nivel Alto).',
    'El procesamiento local garantiza privacidad criptografica integral sin exposicion de terceros.',
  ];
  curY = 568;
  for (const line of linesConf) {
    p1.drawText(sanitizeWinAnsi(line), { x: 42, y: curY, size: 10, font: fontRegular, color: rgb(0.15, 0.18, 0.22) });
    curY -= 16;
  }

  p1.drawText('3. NIVEL DE SERVICIO (SLA), PENALIZACIONES Y RESCISION', {
    x: 42,
    y: 486,
    size: 12,
    font: fontBold,
    color: rgb(0.1, 0.18, 0.38),
  });

  const penaltyText =
    variant === 'v1'
      ? 'El incumplimiento del SLA del 99,95% devengara una penalizacion automatica del 5% mensual.'
      : 'El incumplimiento del SLA del 99,99% devengara una penalizacion severa e inmediata del 18% mensual.';

  const linesSla = [
    penaltyText,
    'Cualquiera de las partes podra resolver anticipadamente el contrato con un preaviso fehaciente de',
    '30 dias naturales en caso de brecha de seguridad, insolvencia o retraso superior a 15 dias habiles.',
    'La jurisdiccion aplicable correspondera exclusivamente a los Juzgados y Tribunales de Madrid.',
  ];
  curY = 464;
  for (const line of linesSla) {
    p1.drawText(sanitizeWinAnsi(line), { x: 42, y: curY, size: 10, font: fontRegular, color: rgb(0.15, 0.18, 0.22) });
    curY -= 16;
  }

  // Highlight Callout Box on Page 1
  p1.drawRectangle({
    x: 42,
    y: 300,
    width: 511,
    height: 76,
    color: rgb(0.95, 0.97, 1),
    borderColor: rgb(0.22, 0.38, 0.78),
    borderWidth: 1.2,
  });
  p1.drawText('NOTA PARA AUDITORIA Y PRUEBAS EN WICER PDF:', {
    x: 54,
    y: 354,
    size: 9.5,
    font: fontBold,
    color: rgb(0.12, 0.26, 0.62),
  });
  p1.drawText(
    '1) Prueba "Editar Texto Nativo" haciendo clic sobre cualquier frase de esta pagina para modificarla.',
    { x: 54, y: 336, size: 9, font: fontRegular, color: rgb(0.2, 0.25, 0.35) }
  );
  p1.drawText(
    '2) Prueba "Auto-Censura Inteligente PII" en la pestana Proteger para detectar NIF, Email, IBAN y Tarjeta.',
    { x: 54, y: 320, size: 9, font: fontRegular, color: rgb(0.2, 0.25, 0.35) }
  );

  // Signature Boxes on Page 1
  p1.drawLine({ start: { x: 60, y: 140 }, end: { x: 250, y: 140 }, thickness: 1, color: rgb(0.4, 0.45, 0.52) });
  p1.drawText('Por NEXACORP IBERIA S.L.', { x: 90, y: 124, size: 9.5, font: fontBold, color: rgb(0.2, 0.2, 0.25) });
  p1.drawLine({ start: { x: 340, y: 140 }, end: { x: 530, y: 140 }, thickness: 1, color: rgb(0.4, 0.45, 0.52) });
  p1.drawText('Por EL PROVEEDOR TECNOLOGICO', { x: 355, y: 124, size: 9.5, font: fontBold, color: rgb(0.2, 0.2, 0.25) });

  // =========================================================================
  // PAGE 2: STRUCTURED FINANCIAL REPORT & DATA TABLE
  // =========================================================================
  const p2 = pdfDoc.addPage([595.28, 841.89]);
  p2.drawText('4. INFORME FINANCIERO Y DESGLOSE OPERATIVO 2026', {
    x: 42,
    y: 790,
    size: 14,
    font: fontBold,
    color: rgb(0.08, 0.14, 0.3),
  });
  p2.drawText('Tabla estructurada lista para extraccion en vivo a Hoja de Calculo, Graficos y Excel (.xlsx)', {
    x: 42,
    y: 770,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.38, 0.44, 0.54),
  });

  const tableHeaders = ['Trimestre', 'Ingresos_EUR', 'Costes_EUR', 'EBITDA_EUR', 'Margen_Pct'];
  const tableRows =
    variant === 'v1'
      ? [
          ['Q1-2026', '420000', '275000', '145000', '34.5%'],
          ['Q2-2026', '485000', '298000', '187000', '38.6%'],
          ['Q3-2026', '530000', '310000', '220000', '41.5%'],
          ['Q4-2026', '640000', '352000', '288000', '45.0%'],
          ['TOTAL', '2075000', '1235000', '840000', '40.5%'],
        ]
      : [
          ['Q1-2026', '420000', '275000', '145000', '34.5%'],
          ['Q2-2026', '510000', '295000', '215000', '42.2%'],
          ['Q3-2026', '590000', '318000', '272000', '46.1%'],
          ['Q4-2026', '710000', '360000', '350000', '49.3%'],
          ['TOTAL', '2230000', '1248000', '982000', '44.0%'],
        ];

  const colX = [45, 155, 270, 385, 490];
  let rowY = 720;

  p2.drawRectangle({ x: 40, y: rowY - 8, width: 515, height: 26, color: rgb(0.11, 0.2, 0.42) });
  tableHeaders.forEach((h, idx) => {
    p2.drawText(h, { x: colX[idx], y: rowY, size: 10, font: fontBold, color: rgb(1, 1, 1) });
  });

  rowY -= 30;
  tableRows.forEach((row, rIdx) => {
    const isTotal = rIdx === tableRows.length - 1;
    p2.drawRectangle({
      x: 40,
      y: rowY - 8,
      width: 515,
      height: 24,
      color: isTotal ? rgb(0.88, 0.92, 0.99) : rIdx % 2 === 0 ? rgb(0.97, 0.98, 1) : rgb(1, 1, 1),
      borderColor: rgb(0.82, 0.86, 0.92),
      borderWidth: 0.5,
    });
    row.forEach((cell, cIdx) => {
      p2.drawText(cell, {
        x: colX[cIdx],
        y: rowY,
        size: 10,
        font: isTotal ? fontBold : fontMono,
        color: rgb(0.12, 0.16, 0.24),
      });
    });
    rowY -= 26;
  });

  p2.drawText('5. CONCLUSIONES EJECUTIVAS DE CRECIMIENTO', {
    x: 42,
    y: 520,
    size: 12,
    font: fontBold,
    color: rgb(0.1, 0.18, 0.38),
  });

  const analysisLines = [
    'La evolucion intertrimestral refleja una expansion sostenida del margen EBITDA impulsada por la',
    'automatizacion documental local y la reduccion de licencias SaaS redundantes en un 37%.',
    'Se recomienda consolidar la inversion en infraestructura de Inteligencia Artificial local y',
    'desplegar flujos de firma criptografica verificable en todas las filiales europeas durante 2027.',
  ];
  curY = 496;
  for (const l of analysisLines) {
    p2.drawText(l, { x: 42, y: curY, size: 10, font: fontRegular, color: rgb(0.16, 0.2, 0.26) });
    curY -= 17;
  }

  // =========================================================================
  // PAGE 3: ARCHITECTURAL / AEC TECHNICAL FLOOR PLAN (SCALE 1:100)
  // =========================================================================
  const p3 = pdfDoc.addPage([595.28, 841.89]);
  p3.drawText('6. PLANO TECNICO AEC - PLANTA CENTRO DE DATOS & LAB I+D (ESCALA 1:100)', {
    x: 42,
    y: 792,
    size: 12.5,
    font: fontBold,
    color: rgb(0.08, 0.16, 0.32),
  });
  p3.drawText('Usa la pestana "Medir / AEC" para calibrar con la barra patron de 5.00 m y medir distancia o area.', {
    x: 42,
    y: 774,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.35, 0.42, 0.52),
  });

  // Outer blueprint frame
  p3.drawRectangle({
    x: 42,
    y: 250,
    width: 510,
    height: 495,
    color: rgb(0.98, 0.99, 1),
    borderColor: rgb(0.15, 0.25, 0.45),
    borderWidth: 1.5,
  });

  // Main Building Perimeter (360 pt x 240 pt -> 12.00 m x 8.00 m @ 30 pt = 1 m)
  p3.drawRectangle({
    x: 110,
    y: 410,
    width: 360,
    height: 240,
    borderColor: rgb(0.08, 0.14, 0.28),
    borderWidth: 3,
    color: rgb(1, 1, 1),
  });

  // Internal rooms
  const serverRoomWidth = variant === 'v1' ? 150 : 185;
  p3.drawRectangle({
    x: 110,
    y: 520,
    width: serverRoomWidth,
    height: 130,
    borderColor: rgb(0.12, 0.3, 0.62),
    borderWidth: 1.8,
    color: rgb(0.93, 0.96, 1),
  });
  p3.drawText('SALA SERVIDORES HPC', { x: 125, y: 590, size: 9.5, font: fontBold, color: rgb(0.1, 0.24, 0.52) });
  p3.drawText(variant === 'v1' ? '5.00 m x 4.33 m (21.65 m2)' : '6.16 m x 4.33 m (26.70 m2)', {
    x: 125,
    y: 575,
    size: 8.5,
    font: fontMono,
    color: rgb(0.2, 0.3, 0.5),
  });

  p3.drawRectangle({
    x: 110 + serverRoomWidth,
    y: 520,
    width: 360 - serverRoomWidth,
    height: 130,
    borderColor: rgb(0.15, 0.45, 0.35),
    borderWidth: 1.8,
    color: rgb(0.94, 0.99, 0.96),
  });
  p3.drawText('LABORATORIO IA & OPTICA', {
    x: 125 + serverRoomWidth,
    y: 590,
    size: 9.5,
    font: fontBold,
    color: rgb(0.1, 0.38, 0.28),
  });

  p3.drawText('SALA DE OPERACIONES & CONTROL NOC (12.00 m ancho total)', {
    x: 145,
    y: 462,
    size: 10,
    font: fontBold,
    color: rgb(0.2, 0.24, 0.32),
  });

  // Dimension lines
  p3.drawLine({ start: { x: 110, y: 675 }, end: { x: 470, y: 675 }, thickness: 1, color: rgb(0.8, 0.15, 0.15) });
  p3.drawLine({ start: { x: 110, y: 668 }, end: { x: 110, y: 682 }, thickness: 1.2, color: rgb(0.8, 0.15, 0.15) });
  p3.drawLine({ start: { x: 470, y: 668 }, end: { x: 470, y: 682 }, thickness: 1.2, color: rgb(0.8, 0.15, 0.15) });
  p3.drawText('COTA PRINCIPAL: 12.00 m', { x: 235, y: 684, size: 9, font: fontBold, color: rgb(0.8, 0.15, 0.15) });

  // Calibration reference bar: 150 pt = 5.00 m
  p3.drawLine({ start: { x: 110, y: 315 }, end: { x: 260, y: 315 }, thickness: 3, color: rgb(0.08, 0.14, 0.28) });
  p3.drawLine({ start: { x: 110, y: 307 }, end: { x: 110, y: 323 }, thickness: 2, color: rgb(0.08, 0.14, 0.28) });
  p3.drawLine({ start: { x: 260, y: 307 }, end: { x: 260, y: 323 }, thickness: 2, color: rgb(0.08, 0.14, 0.28) });
  p3.drawText('BARRA PATRON DE CALIBRACION: 5.00 m (Escala 1:100)', {
    x: 110,
    y: 292,
    size: 9,
    font: fontBold,
    color: rgb(0.08, 0.14, 0.28),
  });

  // =========================================================================
  // PAGE 4: INTERACTIVE ACROFORM & APPROVAL CERTIFICATE
  // =========================================================================
  const p4 = pdfDoc.addPage([595.28, 841.89]);
  p4.drawText('7. FORMULARIO INTERACTIVO DE APROBACION Y FIRMA DIGITAL', {
    x: 42,
    y: 790,
    size: 13.5,
    font: fontBold,
    color: rgb(0.08, 0.14, 0.3),
  });
  p4.drawText('Incluye campos AcroForm reales y lineas para probar el disenador de formularios y firma eSign.', {
    x: 42,
    y: 770,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.38, 0.44, 0.54),
  });

  const form = pdfDoc.getForm();

  p4.drawText('Nombre Completo del Responsable:', { x: 42, y: 720, size: 10, font: fontBold, color: rgb(0.15, 0.2, 0.3) });
  const nameField = form.createTextField('responsable_nombre');
  nameField.setText('Elena Vargas Montoya');
  nameField.addToPage(p4, { x: 245, y: 710, width: 295, height: 24 });

  p4.drawText('Departamento / Unidad de Negocio:', { x: 42, y: 678, size: 10, font: fontBold, color: rgb(0.15, 0.2, 0.3) });
  const deptField = form.createTextField('departamento');
  deptField.setText('Arquitectura Cloud & Ciberseguridad');
  deptField.addToPage(p4, { x: 245, y: 668, width: 295, height: 24 });

  p4.drawText('Dictamen de Revision:', { x: 42, y: 636, size: 10, font: fontBold, color: rgb(0.15, 0.2, 0.3) });
  const statusDropdown = form.createDropdown('dictamen_estado');
  statusDropdown.addOptions(['APROBADO SIN RESERVAS', 'APROBADO CON CONDICIONES', 'PENDIENTE DE AUDITORIA', 'RECHAZADO']);
  statusDropdown.select('APROBADO SIN RESERVAS');
  statusDropdown.addToPage(p4, { x: 245, y: 626, width: 295, height: 24 });

  p4.drawText('Confirmo cumplimiento RGPD / Zero-Cloud:', {
    x: 42,
    y: 594,
    size: 10,
    font: fontBold,
    color: rgb(0.15, 0.2, 0.3),
  });
  const rgpdCheck = form.createCheckBox('cumplimiento_rgpd');
  rgpdCheck.check();
  rgpdCheck.addToPage(p4, { x: 270, y: 589, width: 18, height: 18 });

  // Flat form section to test Auto-Detect Form Fields
  p4.drawText('SECCION PLANA (Prueba "Auto-Detectar Campos" en la pestana Formularios):', {
    x: 42,
    y: 530,
    size: 10.5,
    font: fontBold,
    color: rgb(0.14, 0.28, 0.6),
  });
  p4.drawText('Codigo de Proyecto:', { x: 42, y: 496, size: 10, font: fontRegular, color: rgb(0.2, 0.2, 0.25) });
  p4.drawLine({ start: { x: 165, y: 494 }, end: { x: 365, y: 494 }, thickness: 1, color: rgb(0.3, 0.35, 0.42) });

  p4.drawText('Fecha Efectiva:', { x: 385, y: 496, size: 10, font: fontRegular, color: rgb(0.2, 0.2, 0.25) });
  p4.drawLine({ start: { x: 465, y: 494 }, end: { x: 545, y: 494 }, thickness: 1, color: rgb(0.3, 0.35, 0.42) });

  p4.drawText('Observaciones Adicionales:', { x: 42, y: 458, size: 10, font: fontRegular, color: rgb(0.2, 0.2, 0.25) });
  p4.drawLine({ start: { x: 185, y: 456 }, end: { x: 545, y: 456 }, thickness: 1, color: rgb(0.3, 0.35, 0.42) });

  // Signature & Seal Box
  p4.drawRectangle({
    x: 42,
    y: 230,
    width: 505,
    height: 165,
    borderColor: rgb(0.25, 0.35, 0.55),
    borderWidth: 1.2,
    color: rgb(0.98, 0.99, 1),
  });
  p4.drawText('ESPACIO RESERVADO PARA FIRMA ELECTRONICA (eSign) Y SELLO CRIPTOGRAFICO SHA-256', {
    x: 62,
    y: 372,
    size: 9.5,
    font: fontBold,
    color: rgb(0.18, 0.28, 0.48),
  });
  p4.drawText('Coloca aqui tu firma manuscrita, caligrafica o sello dinamico desde "Proteger y Firmar".', {
    x: 62,
    y: 354,
    size: 9,
    font: fontRegular,
    color: rgb(0.4, 0.45, 0.55),
  });

  return await pdfDoc.save();
}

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
