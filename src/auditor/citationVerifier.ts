import { ExtractedPdf } from "../ingest/pdfExtractor.js";
import { PaperFolderManifest } from "../ingest/folderReader.js";
import { CitationSchema, PaperDossier, PaperDossierSchema } from "./dossierSchema.js";
import { z } from "zod";

export type Citation = z.infer<typeof CitationSchema>;

function normalizePath(value: string): string {
  return value.replace(/\\/g, "/").trim().toLowerCase();
}

function collectKnownSources(manifest: PaperFolderManifest): string[] {
  const known = new Set<string>();
  if (manifest.paperPdfPath) known.add("paper.pdf");
  if (manifest.readmeContent) known.add("readme.md");
  for (const f of manifest.dataFiles) known.add(normalizePath(f));
  for (const f of manifest.supplementFiles) known.add(normalizePath(f));
  return Array.from(known);
}

function isSourceKnown(source: string, knownSources: string[]): boolean {
  const norm = normalizePath(source);
  if (!norm) return false;
  return knownSources.some(
    (known) => norm === known || norm.endsWith(`/${known}`) || known.endsWith(`/${norm}`)
  );
}

function extractReferencedPage(location: string): number | null {
  const match = location.match(/(?:p[áa]gina|page|p\.?)\s*(\d+)/i);
  if (!match) return null;
  const num = Number.parseInt(match[1], 10);
  return Number.isFinite(num) ? num : null;
}

export function verifyDossierCitations(params: {
  dossier: PaperDossier;
  manifest: PaperFolderManifest;
  extractedPdf: ExtractedPdf | null;
}): PaperDossier {
  const { dossier, manifest, extractedPdf } = params;
  const knownSources = collectKnownSources(manifest);

  const updatedEvidence = dossier.evidenceCheck.map((item) => {
    const warnings: string[] = [];
    let validCitationsCount = 0;

    for (const cit of item.citations) {
      const sourceOk = isSourceKnown(cit.source, knownSources);
      const refPage = extractReferencedPage(cit.location);
      const pageOk =
        refPage === null ||
        (extractedPdf !== null &&
          refPage >= 1 &&
          refPage <= extractedPdf.totalPages);

      if (!sourceOk) {
        warnings.push(`fuente "${cit.source}" no localizada en manifiesto`);
      }
      if (!pageOk && extractedPdf) {
        warnings.push(
          `página ${refPage} fuera de rango (totalPages=${extractedPdf.totalPages}) en "${cit.location}"`
        );
      }
      if (sourceOk && pageOk) {
        validCitationsCount++;
      }
    }

    if (
      (item.verdict === "Verified" || item.verdict === "Contradicted") &&
      (item.citations.length === 0 || validCitationsCount === 0)
    ) {
      const reason =
        item.citations.length === 0
          ? "sin citas de respaldo"
          : warnings.join("; ") || "citas sin ubicación/fuente verificable";
      return {
        ...item,
        verdict: "Cannot be assessed" as const,
        rationale: `${item.rationale} [Verificador determinista: degradado a Cannot be assessed (${reason}).]`,
      };
    }

    if (warnings.length > 0) {
      return {
        ...item,
        rationale: `${item.rationale} [Nota de trazabilidad: ${warnings.join("; ")}.]`,
      };
    }

    return item;
  });

  return PaperDossierSchema.parse({
    ...dossier,
    evidenceCheck: updatedEvidence,
  });
}