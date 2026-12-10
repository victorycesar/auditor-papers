import { readFile } from "node:fs/promises";
import { extractText, getDocumentProxy } from "unpdf";
import { z } from "zod";

export const PdfPageSchema = z.object({
  pageNumber: z.number().int().min(1),
  text: z.string(),
  charCount: z.number().int().min(0),
  hasText: z.boolean(),
});

export const ExtractedPdfSchema = z.object({
  filePath: z.string().min(1),
  totalPages: z.number().int().min(0),
  pages: z.array(PdfPageSchema),
  totalChars: z.number().int().min(0),
  hasAnyExtractableText: z.boolean(),
});

export type PdfPage = z.infer<typeof PdfPageSchema>;
export type ExtractedPdfPage = PdfPage;
export type ExtractedPdf = z.infer<typeof ExtractedPdfSchema>;

export async function extractPdfByPage(filePath: string): Promise<ExtractedPdf> {
  const buffer = await readFile(filePath);
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { totalPages, text } = await extractText(pdf, { mergePages: false });

  const rawPages = Array.isArray(text) ? text : [text];

  const pages: PdfPage[] = rawPages.map((pageText, index) => {
    const cleanText = pageText.trim();
    return {
      pageNumber: index + 1,
      text: cleanText,
      charCount: cleanText.length,
      hasText: cleanText.length > 0,
    };
  });

  const totalChars = pages.reduce((acc, p) => acc + p.charCount, 0);

  const result: ExtractedPdf = {
    filePath,
    totalPages,
    pages,
    totalChars,
    hasAnyExtractableText: totalChars > 0,
  };

  return ExtractedPdfSchema.parse(result);
}