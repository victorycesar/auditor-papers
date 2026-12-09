import { readFile } from "node:fs/promises";
import path from "node:path";
import * as XLSX from "xlsx";
import { z } from "zod";

export const TableSheetSchema = z.object({
  sheetName: z.string().min(1),
  columns: z.array(z.string()),
  totalRows: z.number().int().min(0),
  sampleRows: z.array(
    z.object({
      rowNumber: z.number().int().min(1),
      values: z.record(z.string(), z.unknown()),
    })
  ),
  truncated: z.boolean(),
});

export const ReadTableFileSchema = z.object({
  relativePath: z.string().min(1),
  extension: z.string(),
  sheets: z.array(TableSheetSchema),
  parseError: z.string().nullable(),
});

export type TableSheet = z.infer<typeof TableSheetSchema>;
export type ReadTableFile = z.infer<typeof ReadTableFileSchema>;

const TABULAR_EXTENSIONS = new Set([
  ".xlsx",
  ".xls",
  ".xlsm",
  ".csv",
  ".tsv",
  ".ods",
]);

export function isTabularFile(relativePath: string): boolean {
  return TABULAR_EXTENSIONS.has(path.extname(relativePath).toLowerCase());
}

export async function readTabularFile(
  baseFolder: string,
  relativePath: string,
  maxRowsPerSheet = 100
): Promise<ReadTableFile> {
  const ext = path.extname(relativePath).toLowerCase();
  const fullPath = path.join(baseFolder, relativePath);

  try {
    const buffer = await readFile(fullPath);
    const workbook = XLSX.read(buffer, { type: "buffer" });

    const sheets: TableSheet[] = workbook.SheetNames.map((sheetName) => {
      const worksheet = workbook.Sheets[sheetName];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        worksheet,
        { defval: null }
      );

      const columnsSet = new Set<string>();
      for (const row of rawRows) {
        for (const key of Object.keys(row)) {
          columnsSet.add(key);
        }
      }

      const limited = rawRows.slice(0, maxRowsPerSheet).map((row, idx) => ({
        rowNumber: idx + 1,
        values: row,
      }));

      return {
        sheetName,
        columns: Array.from(columnsSet),
        totalRows: rawRows.length,
        sampleRows: limited,
        truncated: rawRows.length > maxRowsPerSheet,
      };
    });

    return ReadTableFileSchema.parse({
      relativePath,
      extension: ext,
      sheets,
      parseError: null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return ReadTableFileSchema.parse({
      relativePath,
      extension: ext,
      sheets: [],
      parseError: message,
    });
  }
}