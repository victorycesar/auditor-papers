import { z } from "zod";
import { PaperDossier } from "./dossierSchema.js";
import { callOpenRouterStructured } from "./openrouterClient.js";

export const CollectionSummarySchema = z.object({
  totalPapersReviewed: z.number().int().min(0),
  conflictingFindings: z.array(z.string()),
  sharedDataStudies: z.array(z.string()),
  neededEvidence: z.array(z.string()),
});

export type CollectionSummary = z.infer<typeof CollectionSummarySchema>;

const COLLECTION_SUMMARY_JSON_SCHEMA = {
  name: "collection_summary",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "totalPapersReviewed",
      "conflictingFindings",
      "sharedDataStudies",
      "neededEvidence",
    ],
    properties: {
      totalPapersReviewed: { type: "integer" },
      conflictingFindings: { type: "array", items: { type: "string" } },
      sharedDataStudies: { type: "array", items: { type: "string" } },
      neededEvidence: { type: "array", items: { type: "string" } },
    },
  },
} as const;

export async function generateCollectionSummary(
  dossiers: PaperDossier[]
): Promise<CollectionSummary> {
  if (dossiers.length === 0) {
    return CollectionSummarySchema.parse({
      totalPapersReviewed: 0,
      conflictingFindings: [],
      sharedDataStudies: [],
      neededEvidence: ["No se auditaron papers en esta ejecución."],
    });
  }

  if (dossiers.length === 1) {
    const single = dossiers[0];
    return CollectionSummarySchema.parse({
      totalPapersReviewed: 1,
      conflictingFindings: [
        "Solo se revisó un paper en esta ejecución; no aplica comparación contradictoria entre múltiples papers.",
      ],
      sharedDataStudies: [
        "Solo se revisó un paper en esta ejecución; no aplica cruce de datos compartidos entre estudios.",
      ],
      neededEvidence:
        single.reportingGaps.missingInformation.length > 0
          ? single.reportingGaps.missingInformation
          : single.questionsForAuthors,
    });
  }

  const compactDossiers = dossiers.map((d) => ({
    paperId: d.paperId,
    summary: d.summary,
    mainClaims: d.mainClaims,
    evidenceCheck: d.evidenceCheck.map((e) => ({
      claimNumber: e.claimNumber,
      verdict: e.verdict,
      rationale: e.rationale,
      citations: e.citations.map((c) => `${c.source} (${c.location})`),
    })),
    dataAndCodeCheck: d.dataAndCodeCheck,
    reportingGaps: d.reportingGaps,
  }));

  const systemPrompt = [
    "Analiza los dossiers de una colección de papers científicos.",
    "Usa ÚNICAMENTE la información presente en los dossiers proporcionados. No inventes datos compartidos ni contradicciones que no estén respaldadas.",
    "Identifica: (1) hallazgos contradictorios entre papers, (2) estudios que comparten los mismos datos o recursos, y (3) qué evidencia adicional se necesita.",
  ].join(" ");

  const userPrompt = [
    "Genera el resumen de la colección a partir de estos dossiers:",
    JSON.stringify(compactDossiers, null, 2),
  ].join("\n\n");

  const result = await callOpenRouterStructured<CollectionSummary>({
    systemPrompt,
    userPrompt,
    jsonSchema: {
      name: COLLECTION_SUMMARY_JSON_SCHEMA.name,
      strict: COLLECTION_SUMMARY_JSON_SCHEMA.strict,
      schema: COLLECTION_SUMMARY_JSON_SCHEMA.schema as unknown as Record<
        string,
        unknown
      >,
    },
    zodSchema: CollectionSummarySchema,
    temperature: 0.1,
  });

  return CollectionSummarySchema.parse({
    ...result,
    totalPapersReviewed: dossiers.length,
  });
}