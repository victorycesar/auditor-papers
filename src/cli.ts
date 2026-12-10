import "dotenv/config";
import { access, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { generateCollectionSummary } from "./auditor/collectionSummary.js";
import { PaperDossier } from "./auditor/dossierSchema.js";
import { auditPaper } from "./auditor/paperAuditor.js";
import { readPaperFolder } from "./ingest/folderReader.js";
import { extractPdfByPage } from "./ingest/pdfExtractor.js";
import { isTabularFile, readTabularFile } from "./ingest/tableReader.js";
import { writeAuditReports } from "./report/markdownWriter.js";

async function exists(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function resolvePaperFolders(inputPath: string): Promise<string[]> {
  const resolved = path.resolve(inputPath);

  let info;
  try {
    info = await stat(resolved);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    if (code === "ENOENT") {
      throw new Error(`La ruta especificada no existe: ${resolved}`);
    }
    throw new Error(`No se pudo acceder a la ruta: ${resolved}`);
  }

  if (!info.isDirectory()) {
    throw new Error(`La ruta no es un directorio: ${resolved}`);
  }

  const hasDirectPdf = await exists(path.join(resolved, "paper.pdf"));
  const hasDirectReadme = await exists(path.join(resolved, "README.md"));

  if (hasDirectPdf || hasDirectReadme) {
    return [resolved];
  }

  const entries = await readdir(resolved, { withFileTypes: true });
  const subdirs = entries
    .filter((e) => e.isDirectory())
    .map((e) => path.join(resolved, e.name))
    .sort();

  if (subdirs.length === 0) {
    throw new Error(
      `No se encontró paper.pdf ni README.md en "${resolved}" ni subcarpetas de papers para auditar.`
    );
  }

  return subdirs;
}

function parseCliArgs(argv: string[]): { targetPath: string; outDir: string } {
  let targetPath: string | null = null;
  let outDir = "./out";

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--out" && argv[i + 1]) {
      outDir = argv[i + 1];
      i++;
    } else if (!arg.startsWith("-") && !targetPath) {
      targetPath = arg;
    }
  }

  if (!targetPath) {
    throw new Error(
      "Uso: pnpm audit -- <ruta-a-paper-o-coleccion> [--out ./out]"
    );
  }

  return { targetPath, outDir };
}

async function main(): Promise<void> {
  const { targetPath, outDir } = parseCliArgs(process.argv.slice(2));
  const paperFolders = await resolvePaperFolders(targetPath);
  const dossiers: PaperDossier[] = [];

  for (const folder of paperFolders) {
    const manifest = await readPaperFolder(folder);
    const extractedPdf = manifest.paperPdfPath
      ? await extractPdfByPage(manifest.paperPdfPath)
      : null;

    const candidateFiles = [...manifest.dataFiles, ...manifest.supplementFiles];
    const tables = [];

    for (const relFile of candidateFiles) {
      if (isTabularFile(relFile)) {
        tables.push(await readTabularFile(manifest.folderPath, relFile));
      }
    }

    const dossier = await auditPaper({
      manifest,
      extractedPdf,
      tables,
    });

    dossiers.push(dossier);
    console.log(`Auditado: ${dossier.paperId} -> ${dossier.recommendation.decision}`);
  }

  const collectionSummary = await generateCollectionSummary(dossiers);
  await writeAuditReports({ outDir, dossiers, collectionSummary });
  console.log(`Reportes guardados en: ${path.resolve(outDir)}`);
}

main().catch((err) => {
  console.error("Error en ejecución:", err instanceof Error ? err.message : err);
  process.exit(1);
});