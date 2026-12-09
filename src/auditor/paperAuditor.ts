import { z } from "zod";
import { ExtractedPdf } from "../ingest/pdfExtractor.js";
import { PaperFolderManifest } from "../ingest/folderReader.js";
import { ReadTableFile } from "../ingest/tableReader.js";
import {
  PAPER_DOSSIER_JSON_SCHEMA,
  PaperDossier,
  PaperDossierSchema,
} from "./dossierSchema.js";
import { callOpenRouterStructured } from "./openrouterClient.js";

export interface AuditPaperInput {
  manifest: PaperFolderManifest;
  extractedPdf: ExtractedPdf | null;
  tables: ReadTableFile[];
}

function trimToWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return text.trim();
  return words.slice(0, maxWords).join(" ");
}

function enforceCitationIntegrity(dossier: PaperDossier): PaperDossier {
  const adjustedEvidence = dossier.evidenceCheck.map((item) => {
    if (
      (item.verdict === "Verified" || item.verdict === "Contradicted") &&
      item.citations.length === 0
    ) {
      return {
        ...item,
        verdict: "Cannot be assessed" as const,
        rationale: `${item.rationale} [Ajustado automáticamente: sin citas de respaldo en la evidencia proporcionada.]`,
      };
    }
    return item;
  });

  const cleanSummary = trimToWords(dossier.summary, 150);

  return PaperDossierSchema.parse({
    ...dossier,
    summary: cleanSummary,
    evidenceCheck: adjustedEvidence,
  });
}

function buildEvidenceContext(input: AuditPaperInput): string {
  const parts: string[] = [];

  parts.push(`PAPER_ID: ${input.manifest.paperId}`);
  parts.push(
    `DIRECTORIOS_FALTANTES_OPCIONALES: ${
      input.manifest.missingOptionalDirs.length > 0
        ? input.manifest.missingOptionalDirs.join(", ")
        : "ninguno"
    }`
  );

  if (input.manifest.readmeContent) {
    parts.push(
      `\n--- ARCHIVO: README.md ---\n${input.manifest.readmeContent.slice(0, 4000)}`
    );
  }

  if (input.extractedPdf) {
    parts.push(
      `\n--- ARCHIVO: paper.pdf (totalPages=${input.extractedPdf.totalPages}, hasAnyExtractableText=${input.extractedPdf.hasAnyExtractableText}) ---`
    );

    let budgetChars = 42000;
    for (const page of input.extractedPdf.pages) {
      if (!page.hasText || budgetChars <= 0) continue;
      const snippet = page.text.slice(0, Math.min(3500, budgetChars));
      budgetChars -= snippet.length;
      parts.push(`[paper.pdf | Página ${page.pageNumber}]\n${snippet}`);
    }
  } else {
    parts.push(`\n--- ARCHIVO: paper.pdf ---\nNo presente en la carpeta.`);
  }

  for (const table of input.tables) {
    parts.push(`\n--- TABLA: ${table.relativePath} ---`);
    if (table.parseError) {
      parts.push(`Error al leer archivo: ${table.parseError}`);
      continue;
    }
    for (const sheet of table.sheets) {
      parts.push(
        `Hoja "${sheet.sheetName}" | columnas: [${sheet.columns.join(", ")}] | totalRows: ${sheet.totalRows} | truncada: ${sheet.truncated}`
      );
      for (const row of sheet.sampleRows.slice(0, 25)) {
        parts.push(
          `Fila ${row.rowNumber}: ${JSON.stringify(row.values)}`
        );
      }
    }
  }

  return parts.join("\n");
}

export async function auditPaper(input: AuditPaperInput): Promise<PaperDossier> {
  const hasPdfText = Boolean(input.extractedPdf?.hasAnyExtractableText);
  const hasReadme = Boolean(input.manifest.readmeContent?.trim());
  const hasReadableTables = input.tables.some(
    (t) => !t.parseError && t.sheets.length > 0
  );

  if (!hasPdfText && !hasReadme && !hasReadableTables) {
    return PaperDossierSchema.parse({
      paperId: input.manifest.paperId,
      summary:
        "No se encontró texto extraíble en paper.pdf, README.md ni tablas legibles en esta carpeta para evaluar las afirmaciones del paper.",
      mainClaims: [
        {
          claimNumber: 1,
          claim:
            "Afirmaciones principales del paper no evaluables por ausencia de contenido legible.",
        },
      ],
      evidenceCheck: [
        {
          claimNumber: 1,
          verdict: "Cannot be assessed",
          rationale:
            "No hay texto extraíble ni datos tabulares legibles disponibles en la carpeta del paper.",
          citations: [],
        },
      ],
      dataAndCodeCheck: {
        verified: [],
        failed: input.tables
          .filter((t) => t.parseError)
          .map((t) => `${t.relativePath}: ${t.parseError}`),
        couldNotBeRun: [
          "Sin texto extraíble ni datos tabulares legibles para verificar.",
        ],
      },
      reportingGaps: {
        documentedProblems: input.tables
          .filter((t) => t.parseError)
          .map((t) => `Error al leer ${t.relativePath}: ${t.parseError}`),
        missingInformation: [
          "Texto extraíble en paper.pdf o datos estructurados legibles en la carpeta.",
        ],
      },
      questionsForAuthors: [
        "¿Existe una versión de paper.pdf con capa de texto seleccionable o datos tabulares adicionales?",
      ],
      recommendation: {
        decision: "Major revision",
        confidence: "Low",
        justification:
          "No es posible verificar el contenido ni los resultados sin texto legible o evidencia accesible.",
      },
    });
  }

  const systemPrompt = [
    "Eres un auditor científico riguroso.",
    "Usa ÚNICAMENTE la evidencia proporcionada en el contexto. Nunca inventes citas, páginas, filas ni resultados.",
    "No uses ni menciones revisiones externas, réplicas, comentarios o correcciones de terceros.",
    "Si falta evidencia o no puedes comprobar una afirmación con los datos dados, usa el veredicto 'Cannot be assessed'.",
    "Cada cita debe indicar 'source' (archivo), 'location' (página, sección, hoja y fila, etc.) y 'evidenceNote' (observación concreta del texto o tabla).",
    "El campo 'summary' debe tener como máximo 150 palabras.",
    "Responde en el mismo idioma que el contenido principal del paper o en español claro y preciso.",
  ].join(" ");

  const userPrompt = [
    "Audita el siguiente paper y genera el dossier estructurado según el esquema requerido:",
    buildEvidenceContext(input),
  ].join("\n\n");

  const rawDossier = await callOpenRouterStructured<PaperDossier>({
    systemPrompt,
    userPrompt,
    jsonSchema: {
      name: PAPER_DOSSIER_JSON_SCHEMA.name,
      strict: PAPER_DOSSIER_JSON_SCHEMA.strict,
      schema: PAPER_DOSSIER_JSON_SCHEMA.schema as unknown as Record<
        string,
        unknown
      >,
    },
    zodSchema: PaperDossierSchema,
    temperature: 0.1,
  });

  const normalized: PaperDossier = {
    ...rawDossier,
    paperId: input.manifest.paperId,
  };

  return enforceCitationIntegrity(normalized);
}