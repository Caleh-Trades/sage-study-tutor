import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  bodyFontSize,
  chunkPages,
  isHeading,
  stripBoilerplate,
  type PdfPage,
} from "@/lib/pdf/chunk";
import { extractPdf } from "@/lib/pdf/extract";

const L = (text: string, fontSize = 11, bold = false) => ({ text, fontSize, bold });
const para = (n: number, word = "content") =>
  Array.from({ length: n }, (_, i) => L(`Line ${i} with some ${word} that reads like body text in a book.`));

describe("isHeading", () => {
  it("detects larger fonts, numbering and labels", () => {
    expect(isHeading(L("Cell Transport", 18), 11)).toBe(true);
    expect(isHeading(L("3.2 Osmosis", 11, true), 11)).toBe(true);
    expect(isHeading(L("Chapter 4", 11), 11)).toBe(true);
  });
  it("rejects body sentences and numbered list items", () => {
    expect(isHeading(L("This is a normal sentence in the body.", 11), 11)).toBe(false);
    expect(isHeading(L("1. Mix the solution thoroughly", 11), 11)).toBe(false);
    expect(isHeading(L("42", 18), 11)).toBe(false);
  });
});

describe("stripBoilerplate", () => {
  it("drops page numbers and repeated running headers", () => {
    const pages: PdfPage[] = Array.from({ length: 5 }, (_, i) => ({
      pageNumber: i + 1,
      lines: [
        L("BIO 101 — Week 3"),
        ...["alpha", "beta", "gamma"].map((w) => L(`Body text about ${w} on page ${"abcde"[i]}.`)),
        L(String(i + 1)),
      ],
    }));
    const out = stripBoilerplate(pages);
    expect(out.every((p) => p.lines.length === 3)).toBe(true);
  });
});

describe("chunkPages", () => {
  it("splits on headings and keeps them inline", () => {
    const pages: PdfPage[] = [
      { pageNumber: 1, lines: [L("Diffusion", 18), ...para(40, "diffusion")] },
      { pageNumber: 2, lines: [L("Osmosis", 18), ...para(40, "osmosis")] },
    ];
    const chunks = chunkPages(pages, { minTokens: 100 });
    expect(chunks.map((c) => c.heading)).toEqual(["Diffusion", "Osmosis"]);
    expect(chunks[1].text.startsWith("## Osmosis")).toBe(true);
    expect(chunks[1]).toMatchObject({ pageStart: 2, pageEnd: 2 });
  });

  it("merges tiny sections and splits huge ones", () => {
    const tiny: PdfPage[] = [
      { pageNumber: 1, lines: [L("A", 18), ...para(2), L("B", 18), ...para(2)] },
    ];
    expect(chunkPages(tiny)).toHaveLength(1);

    const huge: PdfPage[] = [{ pageNumber: 1, lines: [L("Big", 18), ...para(400)] }];
    const parts = chunkPages(huge, { maxTokens: 1000 });
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.tokenEstimate <= 1100)).toBe(true);
    expect(parts[1].heading).toBe("Big (cont.)");
  });

  it("joins multi-line headings", () => {
    const pages: PdfPage[] = [
      { pageNumber: 1, lines: [L("Chapter 3", 22), L("Cell Transport", 22), ...para(30)] },
    ];
    expect(chunkPages(pages)[0].heading).toBe("Chapter 3: Cell Transport");
  });

  it("falls back to per-page chunks without headings", () => {
    const pages: PdfPage[] = [1, 2, 3].map((n) => ({ pageNumber: n, lines: para(60) }));
    const chunks = chunkPages(pages, { minTokens: 100 });
    expect(chunks).toHaveLength(3);
    expect(chunks.every((c) => c.heading === null)).toBe(true);
  });

  it("dehyphenates line-break hyphens", () => {
    const pages: PdfPage[] = [
      { pageNumber: 1, lines: [L("Topic", 18), L("the mito-"), L("chondria produce ATP.")] },
    ];
    expect(chunkPages(pages)[0].text).toContain("mitochondria");
  });

  it("computes body font size by character weight", () => {
    expect(bodyFontSize([{ pageNumber: 1, lines: [L("Title", 24), ...para(5)] }])).toBe(11);
  });
});

describe("extractPdf + chunkPages on real PDFs", () => {
  it("textbook: finds chapter + numbered sections, strips header/page numbers", async () => {
    const pdf = await extractPdf(await readFile("tests/fixtures/textbook.pdf"));
    expect(pdf.totalPages).toBe(8);
    const chunks = chunkPages(pdf.pages);
    const headings = chunks.map((c) => c.heading);
    expect(headings).toEqual([
      "Chapter 3: Cell Transport",
      "3.1 Diffusion",
      "3.2 Osmosis",
      "3.3 Active Transport",
    ]);
    expect(chunks.some((c) => c.text.includes("Course Reader"))).toBe(false);
  });

  it("slides: each slide title becomes structure, small slides get merged", async () => {
    const pdf = await extractPdf(await readFile("tests/fixtures/slides.pdf"));
    const chunks = chunkPages(pdf.pages);
    const all = chunks.map((c) => c.text).join("\n");
    for (const t of ["Supply and Demand", "The Demand Curve", "Elasticity", "Market Equilibrium"])
      expect(all).toContain(`## ${t}`);
  });

  it("scanned: flags low-text pages and yields no chunks", async () => {
    const pdf = await extractPdf(await readFile("tests/fixtures/scanned.pdf"));
    expect(pdf.lowTextPages).toEqual([1]);
    expect(chunkPages(pdf.pages)).toHaveLength(0);
  });
});
