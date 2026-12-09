import { z } from "zod";

export const VerdictSchema = z.enum([
  "Verified",
  "Contradicted",
  "Cannot be assessed",
]);

export const RecommendationDecisionSchema = z.enum([
  "Accept",
  "Minor revision",
  "Major revision",
  "Reject",
]);

export const ConfidenceLevelSchema = z.enum(["High", "Medium", "Low"]);

export const CitationSchema = z.object({
  source: z.string().min(1),
  location: z.string().min(1),
  evidenceNote: z.string().min(1),
});

export const MainClaimSchema = z.object({
  claimNumber: z.number().int().min(1),
  claim: z.string().min(1),
});

export const EvidenceCheckItemSchema = z.object({
  claimNumber: z.number().int().min(1),
  verdict: VerdictSchema,
  rationale: z.string().min(1),
  citations: z.array(CitationSchema),
});

export const PaperDossierSchema = z.object({
  paperId: z.string().min(1),
  summary: z
    .string()
    .min(1)
    .refine(
      (val) => val.trim().split(/\s+/).filter(Boolean).length <= 150,
      { message: "El resumen no debe superar las 150 palabras." }
    ),
  mainClaims: z.array(MainClaimSchema).min(1),
  evidenceCheck: z.array(EvidenceCheckItemSchema),
  dataAndCodeCheck: z.object({
    verified: z.array(z.string()),
    failed: z.array(z.string()),
    couldNotBeRun: z.array(z.string()),
  }),
  reportingGaps: z.object({
    documentedProblems: z.array(z.string()),
    missingInformation: z.array(z.string()),
  }),
  questionsForAuthors: z.array(z.string()),
  recommendation: z.object({
    decision: RecommendationDecisionSchema,
    confidence: ConfidenceLevelSchema,
    justification: z.string().min(1),
  }),
});

export type PaperDossier = z.infer<typeof PaperDossierSchema>;

export const PAPER_DOSSIER_JSON_SCHEMA = {
  name: "paper_review_dossier",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "paperId",
      "summary",
      "mainClaims",
      "evidenceCheck",
      "dataAndCodeCheck",
      "reportingGaps",
      "questionsForAuthors",
      "recommendation",
    ],
    properties: {
      paperId: { type: "string" },
      summary: { type: "string" },
      mainClaims: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["claimNumber", "claim"],
          properties: {
            claimNumber: { type: "integer" },
            claim: { type: "string" },
          },
        },
      },
      evidenceCheck: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["claimNumber", "verdict", "rationale", "citations"],
          properties: {
            claimNumber: { type: "integer" },
            verdict: {
              type: "string",
              enum: ["Verified", "Contradicted", "Cannot be assessed"],
            },
            rationale: { type: "string" },
            citations: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["source", "location", "evidenceNote"],
                properties: {
                  source: { type: "string" },
                  location: { type: "string" },
                  evidenceNote: { type: "string" },
                },
              },
            },
          },
        },
      },
      dataAndCodeCheck: {
        type: "object",
        additionalProperties: false,
        required: ["verified", "failed", "couldNotBeRun"],
        properties: {
          verified: { type: "array", items: { type: "string" } },
          failed: { type: "array", items: { type: "string" } },
          couldNotBeRun: { type: "array", items: { type: "string" } },
        },
      },
      reportingGaps: {
        type: "object",
        additionalProperties: false,
        required: ["documentedProblems", "missingInformation"],
        properties: {
          documentedProblems: { type: "array", items: { type: "string" } },
          missingInformation: { type: "array", items: { type: "string" } },
        },
      },
      questionsForAuthors: { type: "array", items: { type: "string" } },
      recommendation: {
        type: "object",
        additionalProperties: false,
        required: ["decision", "confidence", "justification"],
        properties: {
          decision: {
            type: "string",
            enum: ["Accept", "Minor revision", "Major revision", "Reject"],
          },
          confidence: {
            type: "string",
            enum: ["High", "Medium", "Low"],
          },
          justification: { type: "string" },
        },
      },
    },
  },
} as const;