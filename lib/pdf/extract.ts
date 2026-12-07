import { extractTextItems, getDocumentProxy, inspectPages } from "unpdf";
import type { PdfLine, PdfPage } from "./chunk";

export interface ExtractedPdf {
  totalPages: number;
  pages: PdfPage[];
  /** 1-based page numbers with almost no extractable text (likely scanned). */
  lowTextPages: number[];
}

type Item = Awaited<ReturnType<typeof extractTextItems>>["items"][number][number];

/** Rebuild visual lines from pdf.js text items, keeping the dominant font size. */
function itemsToLines(items: Item[]): PdfLine[] {
  const lines: PdfLine[] = [];
  let text = "";
  let sizeWeights = new Map<number, number>();
  let boldChars = 0;
  let prev: Item | null = null;

  const flush = () => {
    const raw = text.replace(/\u0000/g, "");
    const wellFormed =
      typeof raw.toWellFormed === "function" ? raw.toWellFormed() : raw;
    const t = wellFormed.replace(/\s+/g, " ").trim();
    if (t) {
      let fontSize = 0;
      let best = -1;
      for (const [s, w] of sizeWeights) if (w > best) [fontSize, best] = [s, w];
      lines.push({ text: t, fontSize, bold: boldChars > t.length / 2 });
    }
    text = "";
    sizeWeights = new Map();
    boldChars = 0;
  };

  for (const it of items) {
    // A jump in baseline means a new line even without an explicit EOL.
    if (prev && it.str && Math.abs(it.y - prev.y) > Math.max(prev.fontSize, 1) * 0.6) flush();
    if (it.str) {
      const gap = prev ? it.x - (prev.x + prev.width) : 0;
      if (text && !/\s$/.test(text) && !/^\s/.test(it.str) && gap > it.fontSize * 0.15)
        text += " ";
      text += it.str;
      const s = Math.round(it.fontSize * 10) / 10;
      sizeWeights.set(s, (sizeWeights.get(s) ?? 0) + it.str.length);
      if (/bold|black|heavy|semibold/i.test(it.fontFamily)) boldChars += it.str.length;
      prev = it;
    }
    if (it.hasEOL) flush();
  }
  flush();
  return lines;
}

export async function extractPdf(data: Uint8Array): Promise<ExtractedPdf> {
  // pdf.js may detach the buffer it is given, so hand it a copy.
  const pdf = await getDocumentProxy(data.slice());
  try {
    const { totalPages, items } = await extractTextItems(pdf);
    const inspection = await inspectPages(pdf);
    const pages = items.map((pageItems, i) => ({
      pageNumber: i + 1,
      lines: itemsToLines(pageItems),
    }));
    const lowTextPages = inspection.pages
      .map((p, i) => ({ p, n: i + 1 }))
      .filter(({ p }) => p.textLength - p.invisibleTextLength < 25)
      .map(({ n }) => n);
    return { totalPages, pages, lowTextPages };
  } finally {
    await pdf.cleanup();
  }
}
