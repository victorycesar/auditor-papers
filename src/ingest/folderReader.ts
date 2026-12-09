import { access, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

export const PaperFolderManifestSchema = z.object({
  paperId: z.string().min(1),
  folderPath: z.string().min(1),
  paperPdfPath: z.string().nullable(),
  readmePath: z.string().nullable(),
  readmeContent: z.string().nullable(),
  dataFiles: z.array(z.string()),
  supplementFiles: z.array(z.string()),
  missingOptionalDirs: z.array(z.string()),
});

export type PaperFolderManifest = z.infer<typeof PaperFolderManifestSchema>;

async function pathExists(targetPath: string): Promise<boolean> { // esta funcion verfica si la carpeta existe
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function listFilesRecursive(dirPath: string, baseDir: string): Promise<string[]> { // esta funcion lista los archivos dentro de la carpeta
  if (!(await pathExists(dirPath))) {
    return [];
  }

  const entries = await readdir(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const nested = await listFilesRecursive(fullPath, baseDir);
      files.push(...nested);
    } else if (entry.isFile()) {
      files.push(path.relative(baseDir, fullPath));
    }
  }

  return files.sort();
}

export async function readPaperFolder(folderPath: string): Promise<PaperFolderManifest> {
  const resolvedFolder = path.resolve(folderPath);
  const folderStat = await stat(resolvedFolder);
  if (!folderStat.isDirectory()) {
    throw new Error(`La ruta indicada no es una carpeta: ${resolvedFolder}`);
  }

  const paperId = path.basename(resolvedFolder);
  const pdfCandidate = path.join(resolvedFolder, "paper.pdf");
  const readmeCandidate = path.join(resolvedFolder, "README.md");
  const dataDir = path.join(resolvedFolder, "data");
  const supplementsDir = path.join(resolvedFolder, "supplements");

  const hasPdf = await pathExists(pdfCandidate);
  const hasReadme = await pathExists(readmeCandidate);
  const hasDataDir = await pathExists(dataDir);
  const hasSupplementsDir = await pathExists(supplementsDir);

  const missingOptionalDirs: string[] = [];
  if (!hasDataDir) missingOptionalDirs.push("data");
  if (!hasSupplementsDir) missingOptionalDirs.push("supplements");

  const readmeContent = hasReadme
    ? await readFile(readmeCandidate, "utf8")
    : null;

  const dataFiles = hasDataDir
    ? await listFilesRecursive(dataDir, resolvedFolder)
    : [];

  const supplementFiles = hasSupplementsDir
    ? await listFilesRecursive(supplementsDir, resolvedFolder)
    : [];

  const manifest: PaperFolderManifest = {
    paperId,
    folderPath: resolvedFolder,
    paperPdfPath: hasPdf ? pdfCandidate : null,
    readmePath: hasReadme ? readmeCandidate : null,
    readmeContent,
    dataFiles,
    supplementFiles,
    missingOptionalDirs,
  };

  return PaperFolderManifestSchema.parse(manifest);
}