/**
 * Heading-aware chunking. Pure (no I/O) so it is unit-testable.
 *
 * Pipeline: strip repeated headers/footers → detect body font size →
 * detect headings → split into sections → split oversized / merge tiny sections.
 * Headings are kept inline as "## Heading" lines so merging never loses structure.
 */

export interface PdfLine {
  text: string;
  fontSize: number;
  bold: boolean;
}

export interface PdfPage {
  pageNumber: number;
  lines: PdfLine[];
}

export interface TextChunk {
  heading: string | null;
  text: string;
  pageStart: number;
  pageEnd: number;
  tokenEstimate: number;
}

export interface ChunkOptions {
  minTokens?: number;
  maxTokens?: number;
}

interface Line extends PdfLine {
  page: number;
}

interface Section {
  heading: string | null;
  /** Page the heading appeared on (sections may have a heading but no lines). */
  page?: number;
  lines: Line[];
}

export const estimateTokens = (s: string) => Math.ceil(s.length / 4);

const PAGE_NUMBER_RE = /^(page\s*)?\d{1,4}(\s*(of|\/)\s*\d{1,4})?$/i;
const LABEL_HEADING_RE =
  /^(chapter|section|unit|lecture|module|part|topic|lesson)\s+([\dIVXLC]+|[A-Z])\b/i;
const NUMBERED_HEADING_RE = /^\d{1,2}(\.\d{1,2}){0,3}\.?\s+\p{Lu}/u;
const LABEL_ONLY_RE = /^((chapter|section|unit|lecture|module|part|topic|lesson)\s+\S+|\d{1,2}(\.\d{1,2})*\.?)$/i;

/** Remove page numbers and lines repeated near the top/bottom of many pages. */
export function stripBoilerplate(pages: PdfPage[]): PdfPage[] {
  const norm = (t: string) => t.trim().toLowerCase().replace(/\d+/g, "#");
  const counts = new Map<string, number>();
  for (const p of pages) {
    const edge = new Set(
      [...p.lines.slice(0, 3), ...p.lines.slice(-3)].map((l) => norm(l.text)),
    );
    for (const k of edge) if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const threshold = Math.max(3, Math.ceil(pages.length * 0.5));
  const repeated = new Set(
    pages.length >= 4
      ? [...counts].filter(([, c]) => c >= threshold).map(([k]) => k)
      : [],
  );
  return pages.map((p) => ({
    ...p,
    lines: p.lines.filter((l) => {
      const t = l.text.trim();
      return t && !PAGE_NUMBER_RE.test(t) && !repeated.has(norm(t));
    }),
  }));
}

/** Character-weighted most common font size (rounded to 0.5pt). */
export function bodyFontSize(pages: PdfPage[]): number {
  const weights = new Map<number, number>();
  for (const p of pages)
    for (const l of p.lines) {
      const s = Math.round(l.fontSize * 2) / 2;
      weights.set(s, (weights.get(s) ?? 0) + l.text.length);
    }
  let best = 0;
  let bestW = -1;
  for (const [s, w] of weights) if (w > bestW) [best, bestW] = [s, w];
  return best || 12;
}

export function isHeading(line: PdfLine, body: number): boolean {
  const t = line.text.trim();
  if (t.length < 2 || t.length > 120) return false;
  if (!/\p{L}/u.test(t)) return false;
  if (t.split(/\s+/).length > 14) return false;
  if (LABEL_HEADING_RE.test(t) && t.length <= 100) return true;
  const endsLikeSentence = /[.,;]$/.test(t);
  if (line.fontSize >= body * 1.15 && !endsLikeSentence) return true;
  if (endsLikeSentence) return false;
  // Numbered ("2.1 Osmosis") or bold-at-body-size headings: be stricter on length.
  if (t.length <= 80 && NUMBERED_HEADING_RE.test(t) && line.fontSize >= body * 0.98)
    return line.bold || line.fontSize > body * 1.02 || /^\d+\.\d+/.test(t);
  if (line.bold && t.length <= 60 && line.fontSize >= body) return true;
  return false;
}

function joinHeading(prev: string, next: string) {
  return LABEL_ONLY_RE.test(prev.trim()) ? `${prev}: ${next}` : `${prev} ${next}`;
}

function splitIntoSections(pages: PdfPage[], body: number): Section[] {
  const sections: Section[] = [];
  let cur: Section = { heading: null, lines: [] };
  let prevWasHeading = false;
  for (const p of pages) {
    for (const l of p.lines) {
      const line: Line = { ...l, page: p.pageNumber };
      if (isHeading(l, body)) {
        if (cur.lines.length === 0 && cur.heading && prevWasHeading) {
          cur.heading = joinHeading(cur.heading, l.text.trim()); // multi-line heading
        } else {
          if (cur.heading || cur.lines.length) sections.push(cur);
          cur = { heading: l.text.trim(), lines: [] };
        }
        cur.page ??= p.pageNumber;
        prevWasHeading = true;
      } else {
        cur.lines.push(line);
        prevWasHeading = false;
      }
    }
  }
  if (cur.heading || cur.lines.length) sections.push(cur);
  return sections;
}

const dehyphenate = (s: string) => s.replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2");

function render(sections: Section[]): TextChunk {
  const parts: string[] = [];
  const pagesSeen: number[] = [];
  for (const s of sections) {
    if (s.heading) parts.push(`## ${s.heading}`);
    if (s.page) pagesSeen.push(s.page);
    if (s.lines.length) parts.push(dehyphenate(s.lines.map((l) => l.text.trim()).join("\n")));
    pagesSeen.push(...s.lines.map((l) => l.page));
  }
  const text = parts.join("\n").trim();
  return {
    heading: sections.find((s) => s.heading)?.heading ?? null,
    text,
    pageStart: Math.min(...pagesSeen),
    pageEnd: Math.max(...pagesSeen),
    tokenEstimate: estimateTokens(text),
  };
}

function sectionTokens(s: Section) {
  return estimateTokens((s.heading ?? "") + s.lines.map((l) => l.text).join("\n"));
}

export function chunkPages(rawPages: PdfPage[], opts: ChunkOptions = {}): TextChunk[] {
  const minTokens = opts.minTokens ?? 250;
  const maxTokens = opts.maxTokens ?? 2500;
  const pages = stripBoilerplate(rawPages);
  const body = bodyFontSize(pages);

  let sections: Section[] = splitIntoSections(pages, body);

  // Fallback: no structure detected → one section per page.
  if (sections.filter((s) => s.heading).length === 0) {
    sections = pages
      .filter((p) => p.lines.length)
      .map((p) => ({
        heading: null,
        lines: p.lines.map((l) => ({ ...l, page: p.pageNumber })),
      }));
  }

  // Split oversized sections on line boundaries.
  const sized: Section[] = [];
  for (const s of sections) {
    if (sectionTokens(s) <= maxTokens) {
      sized.push(s);
      continue;
    }
    let part: Section = { heading: s.heading, page: s.page, lines: [] };
    let tokens = 0;
    for (const l of s.lines) {
      const t = estimateTokens(l.text) + 1;
      if (tokens + t > maxTokens && part.lines.length) {
        sized.push(part);
        part = { heading: s.heading ? `${s.heading} (cont.)` : null, lines: [] };
        tokens = 0;
      }
      part.lines.push(l);
      tokens += t;
    }
    if (part.lines.length) sized.push(part);
  }

  // Greedily merge neighbouring sections until each group reaches minTokens.
  const groups: Section[][] = [];
  let group: Section[] = [];
  let groupTokens = 0;
  for (const s of sized) {
    const t = sectionTokens(s);
    if (group.length && (groupTokens >= minTokens || groupTokens + t > maxTokens)) {
      groups.push(group);
      group = [];
      groupTokens = 0;
    }
    group.push(s);
    groupTokens += t;
  }
  if (group.length) {
    // A tiny trailing group is folded into the previous one when it fits.
    const last = groups.at(-1);
    const lastTokens = last?.reduce((n, s) => n + sectionTokens(s), 0) ?? 0;
    if (last && groupTokens < minTokens && lastTokens + groupTokens <= maxTokens)
      last.push(...group);
    else groups.push(group);
  }

  return groups.map(render).filter((c) => c.text.length > 0);
}
