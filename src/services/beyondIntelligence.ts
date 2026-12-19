import { AiConfig, DocumentTab } from '../types/pdf';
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

export function analyzeDocumentLocally(tab: DocumentTab): LocalDocumentInsights {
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

export async function queryDocumentAssistant(
  question: string,
  tab: DocumentTab,
  aiConfig: AiConfig
): Promise<{ answer: string; citations: number[] }> {
  const activeBlocks = tab.nativeTextBlocks.filter((b) => !b.isDeleted && b.currentText.trim());

  // Build page-indexed context
  const pagesText: string[] = [];
  for (let p = 0; p < tab.pageCount; p++) {
    const pText = activeBlocks
      .filter((b) => b.pageIndex === p)
      .map((b) => b.currentText)
      .join('\n');
    pagesText.push(`[PÁGINA ${p + 1}]\n${pText}`);
  }
  const fullIndexedContext = pagesText.join('\n\n').slice(0, 18000);

  // External BYOM Provider support (Ollama, Gemini, OpenAI-compatible)
  if (aiConfig.provider !== 'local-heuristic') {
    try {
      const systemPrompt =
        'Eres el asistente experto de WICER PDF. Responde en español de forma clara y concisa basándote en el documento PDF adjunto. Incluye siempre referencias como [Pág. X] cuando cites datos.';

      if (aiConfig.provider === 'ollama') {
        const endpoint = aiConfig.endpoint || 'http://localhost:11434/api/chat';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: aiConfig.model || 'llama3.2',
            stream: false,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: `DOCUMENTO:\n${fullIndexedContext}\n\nPREGUNTA: ${question}` },
            ],
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status} desde Ollama local`);
        const data = await res.json();
        const content: string = data?.message?.content || 'Sin respuesta del modelo local.';
        return { answer: content, citations: extractPageCitations(content, tab.pageCount) };
      }

      if (aiConfig.provider === 'gemini') {
        if (!aiConfig.apiKey.trim()) throw new Error('Introduce tu API Key de Gemini en Ajustes BYOM.');
        const model = aiConfig.model || 'gemini-2.5-flash';
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          aiConfig.apiKey.trim()
        )}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `${systemPrompt}\n\nDOCUMENTO:\n${fullIndexedContext}\n\nPREGUNTA: ${question}`,
                  },
                ],
              },
            ],
          }),
        });
        if (!res.ok) throw new Error(`Error Gemini API (${res.status})`);
        const data = await res.json();
        const content: string =
          data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No se recibió respuesta de Gemini.';
        return { answer: content, citations: extractPageCitations(content, tab.pageCount) };
      }

      if (aiConfig.provider === 'openai') {
        if (!aiConfig.apiKey.trim()) throw new Error('Introduce tu API Key en Ajustes BYOM.');
        const endpoint = aiConfig.endpoint || 'https://api.openai.com/v1/chat/completions';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${aiConfig.apiKey.trim()}`,
          },
          body: JSON.stringify({
            model: aiConfig.model || 'gpt-4o-mini',
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: `DOCUMENTO:\n${fullIndexedContext}\n\nPREGUNTA: ${question}` },
            ],
          }),
        });
        if (!res.ok) throw new Error(`Error API OpenAI-compatible (${res.status})`);
        const data = await res.json();
        const content: string = data?.choices?.[0]?.message?.content || 'Sin respuesta.';
        return { answer: content, citations: extractPageCitations(content, tab.pageCount) };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        answer: `No se pudo conectar al proveedor BYOM (${msg}). Puedes volver al Motor Analítico Local 100% Offline en el selector superior.`,
        citations: [],
      };
    }
  }

  // 100% Offline Local Retrieval & Synthesis Engine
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
      return { answer: 'No se detectaron identificadores PII expuestos en el documento.', citations: [] };
    }
    const summary = pii
      .slice(0, 8)
      .map((d) => `• ${d.category}: ${d.matchedValue} [Pág. ${d.pageIndex + 1}]`)
      .join('\n');
    return {
      answer: `Se han detectado ${pii.length} datos sensibles (PII) expuestos:\n\n${summary}\n\nConsejo: Pulsa "Auto-Censura PII" en la pestaña Proteger para anonimizarlos permanentemente.`,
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
        'No encontré pasajes exactos con esos términos. Prueba a preguntar por el "resumen ejecutivo", "auditoría de riesgos", "datos sensibles PII", "importes" o palabras clave del documento.',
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

function extractPageCitations(text: string, maxPage: number): number[] {
  const found = new Set<number>();
  const regex = /\[?P[áa]g(?:ina)?\.?\s*(\d+)\]?/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const num = parseInt(m[1], 10);
    if (num >= 1 && num <= maxPage) found.add(num);
  }
  return [...found];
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

export function buildDocumentMindMap(tab: DocumentTab): MindMapNode {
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
  badge: string;
  description: string;
  steps: string[];
}

export const MACRO_PIPELINES: MacroPipelineDef[] = [
  {
    id: 'gdpr-shield',
    name: 'Blindaje Integral RGPD / Zero-Leak',
    badge: 'Seguridad & Privacidad',
    description:
      'Detecta automáticamente todos los datos personales (NIF, IBAN, Tarjetas, Emails, Teléfonos), aplica censura irreversible, estampa marca de agua y purga metadatos.',
    steps: [
      'Escaneo heurístico profundo de PII en todas las páginas',
      'Marcado y aplicación de censura negra permanente con etiqueta [RGPD]',
      'Activación de marca de agua diagonal "COPIA ANONIMIZADA RGPD"',
      'Sanitización de metadatos de autor y software productor',
    ],
  },
  {
    id: 'legal-court-bundle',
    name: 'Dossier Judicial & Foliado Bates + Hash',
    badge: 'Legal & Compliance',
    description:
      'Prepara el documento para presentación jurídica oficial con foliado Bates correlativo, pie de página fechado y sello criptográfico ECDSA P-256 + SHA-256.',
    steps: [
      'Activación de Numeración Legal Bates (EXP-2026-000001...)',
      'Inserción de encabezado y pie oficial con paginación {page}/{total}',
      'Generación de Sello Criptográfico de Integridad SHA-256 + ECDSA',
    ],
  },
  {
    id: 'executive-approval',
    name: 'Cierre Ejecutivo y Sello de Aprobación',
    badge: 'Corporativo',
    description:
      'Estampa sello dinámico "APROBADO" con fecha en la portada, configura pie corporativo confidencial y deja el expediente listo para distribución.',
    steps: [
      'Inserción de sello vectorial dinámico "APROBADO" con marca temporal en Pág. 1',
      'Pie de página corporativo "CONFIDENCIAL - DISTRIBUCIÓN CONTROLADA"',
      'Actualización automática del registro de auditoría',
    ],
  },
];
