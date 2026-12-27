import { DocumentTab } from '../types/pdf';
import { scanDocumentForPii } from './securityAndPii';

export interface RiskFinding {
  id: string;
  severity: 'alta' | 'media' | 'info';
  category: string;
  excerpt: string;
  pageNumber: number;
}

export interface LocalDocumentInsights {
  wordCount: number;
  estimatedReadMinutes: number;
  executiveSummary: Array<{ text: string; pageNumber: number }>;
  keyAmounts: Array<{ value: string; pageNumber: number }>;
  riskFindings: RiskFinding[];
  piiCount: number;
}

export function analyzeDocumentLocally(tab: Pick<DocumentTab, 'nativeTextBlocks'>): LocalDocumentInsights {
  const activeBlocks = tab.nativeTextBlocks.filter((b) => !b.isDeleted && b.currentText.trim());
  const fullText = activeBlocks.map((b) => b.currentText).join(' ');
  const words = fullText.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const estimatedReadMinutes = Math.max(1, Math.ceil(wordCount / 220));

  // Score informative blocks for executive summary
  const scored = activeBlocks
    .filter((b) => b.currentText.length >= 45 && !b.bold)
    .map((b) => {
      const txt = b.currentText.toLowerCase();
      let score = Math.min(3, b.currentText.length / 40);
      if (/(contrato|presupuesto|ebitda|margen|confidencial|penalizaci|recomienda|objetivo|acuerdo|sla)/.test(txt)) {
        score += 4;
      }
      if (/\d+%|\d+[.,]\d+/.test(txt)) score += 2.5;
      return { block: b, score };
    })
    .sort((a, b) => b.score - a.score);

  const pickedPages = new Set<string>();
  const executiveSummary: Array<{ text: string; pageNumber: number }> = [];
  for (const item of scored) {
    if (executiveSummary.length >= 5) break;
    const key = `${item.block.pageIndex}-${Math.round(item.block.y * 10)}`;
    if (!pickedPages.has(key)) {
      pickedPages.add(key);
      executiveSummary.push({
        text: item.block.currentText,
        pageNumber: item.block.pageIndex + 1,
      });
    }
  }
  executiveSummary.sort((a, b) => a.pageNumber - b.pageNumber);

  // Extract monetary figures
  const amountRegex = /\b\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?\s?(?:EUR|USD|€|\$)\b/gi;
  const keyAmounts: Array<{ value: string; pageNumber: number }> = [];
  for (const b of activeBlocks) {
    const matches = b.currentText.match(amountRegex);
    if (matches) {
      matches.forEach((m) => {
        if (!keyAmounts.some((ka) => ka.value === m && ka.pageNumber === b.pageIndex + 1)) {
          keyAmounts.push({ value: m, pageNumber: b.pageIndex + 1 });
        }
      });
    }
  }

  // Audit legal, security & financial risk clauses
  const riskFindings: RiskFinding[] = [];
  const rules: Array<{
    category: string;
    severity: RiskFinding['severity'];
    regex: RegExp;
  }> = [
    {
      category: 'Penalización / SLA Crítico',
      severity: 'alta',
      regex: /(penalizaci[oó]n|incumplimiento|multa|recargo|indemnizaci[oó]n)/i,
    },
    {
      category: 'Rescisión / Resolución Anticipada',
      severity: 'media',
      regex: /(resolver anticipadamente|rescisi[oó]n|preaviso|insolvencia|brecha)/i,
    },
    {
      category: 'Restricción Confidencialidad / RGPD',
      severity: 'alta',
      regex: /(estrictamente confidencial|prohibida su subida|rgpd|secreto)/i,
    },
    {
      category: 'Jurisdicción & Fuero Legal',
      severity: 'info',
      regex: /(jurisdicci[oó]n|juzgados|tribunales|arbitraje)/i,
    },
  ];

  activeBlocks.forEach((b) => {
    for (const rule of rules) {
      if (rule.regex.test(b.currentText)) {
        riskFindings.push({
          id: `risk-${b.id}-${rule.category}`,
          severity: rule.severity,
          category: rule.category,
          excerpt: b.currentText,
          pageNumber: b.pageIndex + 1,
        });
      }
    }
  });

  const piiDetections = scanDocumentForPii(activeBlocks, ['NIF/DNI', 'IBAN', 'TARJETA', 'EMAIL', 'TELEFONO']);

  return {
    wordCount,
    estimatedReadMinutes,
    executiveSummary,
    keyAmounts,
    riskFindings,
    piiCount: piiDetections.length,
  };
}

/** Responde buscando en el texto del documento, sin conexión ni servicios externos. */
export function queryDocumentAssistant(
  question: string,
  tab: DocumentTab
): { answer: string; citations: number[] } {
  const activeBlocks = tab.nativeTextBlocks.filter((b) => !b.isDeleted && b.currentText.trim());

  const qLower = question
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const insights = analyzeDocumentLocally(tab);

  if (/(resumen|resumir|ejecutivo|de que trata|sintesis)/.test(qLower)) {
    const bullets = insights.executiveSummary
      .map((s) => `• ${s.text} [Pág. ${s.pageNumber}]`)
      .join('\n');
    const pages = [...new Set(insights.executiveSummary.map((s) => s.pageNumber))];
    return {
      answer: `Resumen Ejecutivo Local (${insights.wordCount} palabras, ${tab.pageCount} páginas):\n\n${
        bullets || 'El documento contiene principalmente elementos gráficos o formularios.'
      }`,
      citations: pages,
    };
  }

  if (/(riesgo|penalizaci|clausula|auditoria|legal|sla)/.test(qLower)) {
    if (insights.riskFindings.length === 0) {
      return {
        answer: 'No se han detectado cláusulas de penalización o riesgo contractual explícito en el texto.',
        citations: [],
      };
    }
    const lines = insights.riskFindings.map(
      (r) => `• [${r.severity.toUpperCase()} - ${r.category}] "${r.excerpt}" [Pág. ${r.pageNumber}]`
    );
    return {
      answer: `Auditoría Local de Cláusulas y Riesgos:\n\n${lines.join('\n')}`,
      citations: [...new Set(insights.riskFindings.map((r) => r.pageNumber))],
    };
  }

  if (/(pii|datos personales|sensibles|rgpd|nif|iban|privacidad)/.test(qLower)) {
    const pii = scanDocumentForPii(activeBlocks, ['NIF/DNI', 'IBAN', 'TARJETA', 'EMAIL', 'TELEFONO']);
    if (pii.length === 0) {
      return { answer: 'No he encontrado datos personales en el documento.', citations: [] };
    }
    const summary = pii
      .slice(0, 8)
      .map((d) => `• ${d.category}: ${d.matchedValue} [Pág. ${d.pageIndex + 1}]`)
      .join('\n');
    return {
      answer: `Se han detectado ${pii.length} datos personales:\n\n${summary}\n\nPara eliminarlos, abre la pestaña Seguridad y pulsa «Marcar todos».`,
      citations: [...new Set(pii.map((d) => d.pageIndex + 1))],
    };
  }

  // Keyword / BM25 Passage Retrieval across blocks
  const queryTokens = qLower
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !['para', 'como', 'este', 'esta', 'cual', 'cuales', 'tiene', 'donde'].includes(t));

  const matches = activeBlocks
    .map((b) => {
      const norm = b.currentText
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      let hits = 0;
      for (const tok of queryTokens) {
        if (norm.includes(tok)) hits += 2;
      }
      return { block: b, hits };
    })
    .filter((m) => m.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 4);

  if (matches.length === 0) {
    return {
      answer:
        'No encontré pasajes exactos con esos términos. Prueba a preguntar por el "resumen ejecutivo", "auditoría de riesgos", "datos personales", "importes" o palabras clave del documento.',
      citations: [],
    };
  }

  const lines = matches.map((m) => `• "${m.block.currentText}" [Pág. ${m.block.pageIndex + 1}]`);
  const citations = [...new Set(matches.map((m) => m.block.pageIndex + 1))];
  return {
    answer: `Pasajes relevantes encontrados en el documento:\n\n${lines.join('\n')}`,
    citations,
  };
}

// =========================================================================
// INTERACTIVE KNOWLEDGE GRAPH / MIND MAP GENERATOR
// =========================================================================

export interface MindMapNode {
  id: string;
  label: string;
  pageIndex: number;
  category: 'root' | 'section' | 'metric' | 'table' | 'risk';
  children: MindMapNode[];
}

export function buildDocumentMindMap(
  tab: Pick<DocumentTab, 'name' | 'metadata' | 'pageCount' | 'nativeTextBlocks' | 'bookmarks' | 'extractedTables'>
): MindMapNode {
  const insights = analyzeDocumentLocally(tab);
  const rootTitle = (tab.metadata.title || tab.name).replace(/\.pdf$/i, '').slice(0, 42);

  const sectionNodes: MindMapNode[] = [];

  if (tab.bookmarks.length > 0) {
    tab.bookmarks.slice(0, 7).forEach((bm) => {
      const pageTables = tab.extractedTables.filter((t) => t.pageIndex === bm.pageIndex);
      const pageAmounts = insights.keyAmounts.filter((a) => a.pageNumber === bm.pageIndex + 1).slice(0, 2);
      const pageRisks = insights.riskFindings.filter((r) => r.pageNumber === bm.pageIndex + 1).slice(0, 1);

      const children: MindMapNode[] = [
        ...pageAmounts.map((a, idx) => ({
          id: `mm-amt-${bm.id}-${idx}`,
          label: `Importe: ${a.value}`,
          pageIndex: bm.pageIndex,
          category: 'metric' as const,
          children: [],
        })),
        ...pageTables.map((t) => ({
          id: `mm-tbl-${t.id}`,
          label: `${t.title} (${t.rows.length} filas)`,
          pageIndex: bm.pageIndex,
          category: 'table' as const,
          children: [],
        })),
        ...pageRisks.map((r) => ({
          id: `mm-rsk-${r.id}`,
          label: `Alerta: ${r.category}`,
          pageIndex: bm.pageIndex,
          category: 'risk' as const,
          children: [],
        })),
      ];

      sectionNodes.push({
        id: `mm-sec-${bm.id}`,
        label: bm.title.slice(0, 38),
        pageIndex: bm.pageIndex,
        category: 'section',
        children,
      });
    });
  } else {
    for (let p = 0; p < Math.min(tab.pageCount, 8); p++) {
      const firstLine =
        tab.nativeTextBlocks.find((b) => b.pageIndex === p && !b.isDeleted)?.currentText.slice(0, 34) ||
        `Contenido Página ${p + 1}`;
      sectionNodes.push({
        id: `mm-page-${p}`,
        label: `Pág. ${p + 1}: ${firstLine}`,
        pageIndex: p,
        category: 'section',
        children: [],
      });
    }
  }

  return {
    id: 'mm-root',
    label: rootTitle,
    pageIndex: 0,
    category: 'root',
    children: sectionNodes,
  };
}

// =========================================================================
// BIONIC READING & RSVP SPEED READER HELPERS
// =========================================================================

export function splitWordForBionic(word: string): { boldPart: string; restPart: string } {
  if (word.length <= 1) return { boldPart: word, restPart: '' };
  if (word.length <= 3) return { boldPart: word.slice(0, 1), restPart: word.slice(1) };
  const cut = Math.ceil(word.length * 0.45);
  return { boldPart: word.slice(0, cut), restPart: word.slice(cut) };
}

export function extractSpeedReaderStream(tab: DocumentTab): Array<{ word: string; pageIndex: number }> {
  const tokens: Array<{ word: string; pageIndex: number }> = [];
  tab.nativeTextBlocks
    .filter((b) => !b.isDeleted && b.currentText.trim())
    .sort((a, b) => (a.pageIndex !== b.pageIndex ? a.pageIndex - b.pageIndex : a.y - b.y))
    .forEach((b) => {
      b.currentText
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .forEach((w) => tokens.push({ word: w, pageIndex: b.pageIndex }));
    });
  return tokens;
}

// =========================================================================
// MACRO PIPELINE DEFINITIONS (BEYOND ADOBE ACTION WIZARD)
// =========================================================================

export interface MacroPipelineDef {
  id: string;
  name: string;
  description: string;
  steps: string[];
}

export const MACRO_PIPELINES: MacroPipelineDef[] = [
  {
    id: 'gdpr-shield',
    name: 'Anonimizar',
    description:
      'Censura los datos personales detectados, añade una marca de agua y borra los datos internos del archivo.',
    steps: [
      'Busca NIF, IBAN, tarjetas, correos y teléfonos',
      'Los censura de forma definitiva',
      'Añade la marca «COPIA ANONIMIZADA RGPD»',
      'Borra autor y programa de origen',
    ],
  },
  {
    id: 'legal-court-bundle',
    name: 'Expediente numerado',
    description:
      'Numera todas las páginas y añade un pie con el número de folio.',
    steps: [
      'Numera las páginas (EXP-2026-000001…)',
      'Añade un pie con el número de folio y la fecha',
    ],
  },
  {
    id: 'executive-approval',
    name: 'Aprobar',
    description:
      'Sella la primera página como aprobada y añade un pie confidencial.',
    steps: [
      'Pone el sello «APROBADO» con fecha en la página 1',
      'Añade el pie «CONFIDENCIAL - DISTRIBUCIÓN CONTROLADA»',
      'Lo anota en el historial',
    ],
  },
];
