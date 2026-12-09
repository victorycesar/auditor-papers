import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { CollectionSummary } from "../auditor/collectionSummary.js";
import { PaperDossier } from "../auditor/dossierSchema.js";
import { env } from "../config/env.js";

function renderDossierMarkdown(dossier: PaperDossier): string {
  const lines: string[] = [];

  lines.push(`# Review Dossier: ${dossier.paperId}`);
  lines.push("");
  lines.push("## Summary");
  lines.push(dossier.summary);
  lines.push("");

  lines.push("## Main claims");
  for (const item of dossier.mainClaims) {
    lines.push(`${item.claimNumber}. ${item.claim}`);
  }
  lines.push("");

  lines.push("## Evidence check");
  for (const ev of dossier.evidenceCheck) {
    lines.push(`### Claim ${ev.claimNumber}: ${ev.verdict}`);
    lines.push(ev.rationale);
    if (ev.citations.length === 0) {
      lines.push("- Citations: None provided");
    } else {
      for (const c of ev.citations) {
        lines.push(`- Source: \`${c.source}\` | Location: ${c.location} — ${c.evidenceNote}`);
      }
    }
    lines.push("");
  }

  lines.push("## Data and code check");
  lines.push("### Verified");
  if (dossier.dataAndCodeCheck.verified.length === 0) {
    lines.push("- None");
  } else {
    for (const v of dossier.dataAndCodeCheck.verified) lines.push(`- ${v}`);
  }
  lines.push("### Failed");
  if (dossier.dataAndCodeCheck.failed.length === 0) {
    lines.push("- None");
  } else {
    for (const f of dossier.dataAndCodeCheck.failed) lines.push(`- ${f}`);
  }
  lines.push("### Could not be run");
  if (dossier.dataAndCodeCheck.couldNotBeRun.length === 0) {
    lines.push("- None");
  } else {
    for (const u of dossier.dataAndCodeCheck.couldNotBeRun) lines.push(`- ${u}`);
  }
  lines.push("");

  lines.push("## Reporting gaps");
  lines.push("### Documented problems");
  if (dossier.reportingGaps.documentedProblems.length === 0) {
    lines.push("- None");
  } else {
    for (const p of dossier.reportingGaps.documentedProblems) lines.push(`- ${p}`);
  }
  lines.push("### Missing information");
  if (dossier.reportingGaps.missingInformation.length === 0) {
    lines.push("- None");
  } else {
    for (const m of dossier.reportingGaps.missingInformation) lines.push(`- ${m}`);
  }
  lines.push("");

  lines.push("## Questions for the authors");
  if (dossier.questionsForAuthors.length === 0) {
    lines.push("- None");
  } else {
    for (const q of dossier.questionsForAuthors) lines.push(`- ${q}`);
  }
  lines.push("");

  lines.push("## Recommendation");
  lines.push(`- **Decision:** ${dossier.recommendation.decision}`);
  lines.push(`- **Confidence:** ${dossier.recommendation.confidence}`);
  lines.push(`- **Justification:** ${dossier.recommendation.justification}`);
  lines.push("");

  return lines.join("\n");
}

function renderCollectionSummaryMarkdown(summary: CollectionSummary): string {
  const lines: string[] = [];

  lines.push("# Collection Summary");
  lines.push("");
  lines.push(`Total papers reviewed: **${summary.totalPapersReviewed}**`);
  lines.push("");

  lines.push("## Conflicting findings across papers");
  if (summary.conflictingFindings.length === 0) {
    lines.push("- None identified.");
  } else {
    for (const item of summary.conflictingFindings) lines.push(`- ${item}`);
  }
  lines.push("");

  lines.push("## Studies sharing the same data");
  if (summary.sharedDataStudies.length === 0) {
    lines.push("- None identified.");
  } else {
    for (const item of summary.sharedDataStudies) lines.push(`- ${item}`);
  }
  lines.push("");

  lines.push("## Further evidence needed");
  if (summary.neededEvidence.length === 0) {
    lines.push("- None identified.");
  } else {
    for (const item of summary.neededEvidence) lines.push(`- ${item}`);
  }
  lines.push("");

  return lines.join("\n");
}

export async function writeAuditReports(params: {
  outDir: string;
  dossiers: PaperDossier[];
  collectionSummary: CollectionSummary;
}): Promise<void> {
  const resolvedOut = path.resolve(params.outDir);
  await mkdir(resolvedOut, { recursive: true });

  for (const dossier of params.dossiers) {
    const filePath = path.join(resolvedOut, `${dossier.paperId}.md`);
    await writeFile(filePath, renderDossierMarkdown(dossier), "utf8");
  }

  await writeFile(
    path.join(resolvedOut, "collection-summary.md"),
    renderCollectionSummaryMarkdown(params.collectionSummary),
    "utf8"
  );

  await writeFile(
    path.join(resolvedOut, "report.json"),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        modelUsed: env.OPENROUTER_MODEL,
        dossiers: params.dossiers,
        collectionSummary: params.collectionSummary,
      },
      null,
      2
    ),
    "utf8"
  );
}