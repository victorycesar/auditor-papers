import { ExtractedPdfPage } from "./pdfExtractor.js";

const HIGH_SIGNAL_KEYWORDS = [
  "method",
  "methodology",
  "experiment",
  "experiments",
  "evaluation",
  "result",
  "results",
  "table",
  "figure",
  "limitation",
  "limitations",
  "threat",
  "threats to validity",
  "dataset",
  "data",
  "code",
  "reproduc",
  "ablation",
  "conclusion",
  "método",
  "metodología",
  "resultado",
  "resultados",
  "tabla",
  "limitación",
  "limitaciones",
  "datos",
];

function scorePage(page: ExtractedPdfPage): number {
  const lower = page.text.toLowerCase();
  let score = 0;

  // Impulso leve a las primeras páginas (resumen / introducción / contexto)
  if (page.pageNumber === 1) score += 4;
  else if (page.pageNumber === 2) score += 2;

  for (const kw of HIGH_SIGNAL_KEYWORDS) {
    if (lower.includes(kw)) {
      score += 2;
    }
  }

  // Presencia de cifras o métricas (habitual en resultados y tablas)
  const numberMatches = page.text.match(/\b\d+(?:\.\d+)?%?\b/g);
  if (numberMatches && numberMatches.length >= 5) {
    score += 2;
  }

  return score;
}

export function selectRelevantPages(
  pages: ExtractedPdfPage[],
  maxTotalChars = 42000,
  maxPerPageChars = 3500
): Array<{ pageNumber: number; snippet: string }> {
  const candidates = pages.filter((p) => p.hasText && p.text.trim().length > 0);
  if (candidates.length === 0 || maxTotalChars <= 0) {
    return [];
  }

  const ranked = [...candidates]
    .map((page, idx) => ({
      page,
      idx,
      score: scorePage(page),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.page.pageNumber - b.page.pageNumber;
    });

  const chosen: Array<{ pageNumber: number; snippet: string }> = [];
  let remaining = maxTotalChars;

  for (const item of ranked) {
    if (remaining <= 0) break;
    const take = Math.min(maxPerPageChars, remaining, item.page.text.length);
    if (take <= 0) continue;

    chosen.push({
      pageNumber: item.page.pageNumber,
      snippet: item.page.text.slice(0, take),
    });
    remaining -= take;
  }

  return chosen.sort((a, b) => a.pageNumber - b.pageNumber);
}