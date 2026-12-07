import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import type { Notes, StudyTable, VisualDiagram } from "@/lib/ai/schemas";

const PAGE_W = 612; // US Letter width (pt)
const PAGE_H = 792; // US Letter height (pt)
const MARGIN = 50;
const CONTENT_W = PAGE_W - MARGIN * 2; // 512 pt
const BOTTOM_LIMIT = 56; // Above footer line (y=39) & footer text (y=26)

const UNICODE_REPLACEMENTS: [RegExp, string][] = [
  [/[\u2018\u2019\u201A]/g, "'"],
  [/[\u201C\u201D\u201E]/g, '"'],
  [/\u2014/g, "--"],
  [/\u2013|\u2212/g, "-"],
  [/\u2026/g, "..."],
  [/\u2192|\u27F6|\u21D2/g, "->"],
  [/\u2190|\u27F5|\u21D0/g, "<-"],
  [/\u2194|\u21D4/g, "<->"],
  [/\u2264/g, "<="],
  [/\u2265/g, ">="],
  [/\u2260/g, "!="],
  [/\u2248/g, "~="],
  [/\u00A0/g, " "],
  [/\u0394(?=[A-Za-z])/g, "Delta "],
  [/\u0394/g, "Delta"],
  [/\u03B1/g, "alpha"],
  [/\u03B2/g, "beta"],
  [/\u03B3/g, "gamma"],
  [/\u03B4/g, "delta"],
  [/\u03B5/g, "epsilon"],
  [/\u03B8/g, "theta"],
  [/\u03BB/g, "lambda"],
  [/\u03BC/g, "mu"],
  [/\u03C0/g, "pi"],
  [/\u03C1/g, "rho"],
  [/\u03C3/g, "sigma"],
  [/\u03C9/g, "omega"],
  [/\u03A3/g, "Sigma"],
  [/\u03A9/g, "Ohm"],
  [/\u221E/g, "infinity"],
  [/\u221A/g, "sqrt"],
  [/\u2211/g, "Sum"],
  [/\u2022/g, "-"],
  [/\u2080/g, "0"],
  [/\u2081/g, "1"],
  [/\u2082/g, "2"],
  [/\u2083/g, "3"],
  [/\u2084/g, "4"],
  [/\u2085/g, "5"],
  [/\u2086/g, "6"],
  [/\u2087/g, "7"],
  [/\u2088/g, "8"],
  [/\u2089/g, "9"],
  [/\u2070/g, "^0"],
  [/\u00B9/g, "^1"],
  [/\u00B2/g, "^2"],
  [/\u00B3/g, "^3"],
  [/\u2074/g, "^4"],
  [/\u2075/g, "^5"],
  [/\u2076/g, "^6"],
  [/\u2077/g, "^7"],
  [/\u2078/g, "^8"],
  [/\u2079/g, "^9"],
];

/**
 * Normalize Unicode strings into WinAnsi-safe ASCII/Latin-1 text so StandardFonts
 * never throw encoding errors or drop math/comparison meaning.
 */
export function toWinAnsiSafe(input: string, font?: PDFFont): string {
  let s = input;
  for (const [pattern, replacement] of UNICODE_REPLACEMENTS) {
    s = s.replace(pattern, replacement);
  }
  // Strip variation selectors & combining marks after base replacements
  s = s.replace(/[\uFE00-\uFE0F\u200B-\u200D]/g, "");

  let out = "";
  for (const ch of s) {
    if (ch === "\n" || ch === "\r" || ch === "\t") {
      out += ch === "\t" ? "  " : ch;
      continue;
    }
    const code = ch.charCodeAt(0);
    // Keep printable ASCII and WinAnsi Latin-1 characters
    const isBasicSafe =
      (code >= 0x20 && code <= 0x7e) || (code >= 0xa1 && code <= 0xff);
    if (!isBasicSafe) {
      continue;
    }
    if (font) {
      try {
        font.encodeText(ch);
        out += ch;
      } catch {
        // Skip unsupported glyph
      }
    } else {
      out += ch;
    }
  }
  return out;
}

const COLORS = {
  indigo: rgb(0.31, 0.275, 0.898), // #4F46E5
  indigoDark: rgb(0.216, 0.188, 0.639), // #3730A3
  indigoSoft: rgb(0.933, 0.949, 1.0), // #EEF2FF
  indigoBorder: rgb(0.78, 0.824, 0.996), // #C7D2FE
  textDark: rgb(0.094, 0.094, 0.106), // #18181B
  textMuted: rgb(0.322, 0.322, 0.357), // #52525B
  textLight: rgb(0.443, 0.443, 0.478), // #71717A
  surface: rgb(0.98, 0.98, 0.992), // #FAFAFD
  white: rgb(1, 1, 1),
  border: rgb(0.84, 0.85, 0.89),
  amberAccent: rgb(0.851, 0.467, 0.024), // #D97706
  amberSoft: rgb(1, 0.984, 0.922), // #FFFBEB
  amberBorder: rgb(0.992, 0.902, 0.541), // #FDE68A
  emeraldAccent: rgb(0.02, 0.588, 0.412), // #059669
  emeraldSoft: rgb(0.925, 0.992, 0.961), // #ECFDF5
  emeraldBorder: rgb(0.655, 0.953, 0.816), // #A7F3D0
  tableHeaderBg: rgb(0.24, 0.22, 0.58),
  tableStripeBg: rgb(0.965, 0.969, 0.996),
};

function wrapLines(
  rawText: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): string[] {
  const safe = toWinAnsiSafe(rawText, font).replace(/\r\n/g, "\n").trim();
  if (!safe) return [];

  const paragraphs = safe.split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (lines.length > 0) lines.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = "";

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) {
        lines.push(current);
        current = "";
      }
      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        current = word;
      } else {
        // Hard-break oversized single token so it never overflows horizontally
        let chunk = "";
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, size) > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      }
    }
    if (current) {
      lines.push(current);
    }
  }

  return lines;
}

function truncateToWidth(
  rawText: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): string {
  const safe = toWinAnsiSafe(rawText, font).replace(/\s+/g, " ").trim();
  if (!safe) return "";
  if (font.widthOfTextAtSize(safe, size) <= maxWidth) return safe;

  const ellipsis = "...";
  const targetW = Math.max(12, maxWidth - font.widthOfTextAtSize(ellipsis, size));
  let out = "";
  for (const ch of safe) {
    if (font.widthOfTextAtSize(out + ch, size) > targetW) break;
    out += ch;
  }
  return (out.trimEnd() || safe.slice(0, 1)) + ellipsis;
}

function computeColumnWidths(table: StudyTable, totalWidth: number): number[] {
  const colCount = table.columns.length;
  const minW = Math.min(68, totalWidth / colCount);
  const weights = table.columns.map((col, idx) => {
    let maxLen = col.length;
    for (const row of table.rows) {
      const cellLen = (row[idx] ?? "").length;
      if (cellLen > maxLen) maxLen = cellLen;
    }
    return Math.max(10, Math.min(55, maxLen));
  });

  const weightSum = weights.reduce((a, b) => a + b, 0) || colCount;
  const widths = weights.map((w) =>
    Math.max(minW, (w / weightSum) * totalWidth),
  );

  // Normalize exact sum to totalWidth while preserving minimum column width
  let currentSum = widths.reduce((a, b) => a + b, 0);
  if (Math.abs(currentSum - totalWidth) > 0.01) {
    for (let iter = 0; iter < 6 && Math.abs(currentSum - totalWidth) > 0.01; iter++) {
      const adjustable = widths
        .map((w, i) => ({ w, i }))
        .filter((item) => (currentSum > totalWidth ? item.w > minW + 1 : true));
      if (adjustable.length === 0) break;
      const adjSum = adjustable.reduce((acc, item) => acc + item.w, 0);
      const diff = totalWidth - currentSum;
      for (const item of adjustable) {
        const nextW = item.w + diff * (item.w / adjSum);
        widths[item.i] = Math.max(minW, nextW);
      }
      currentSum = widths.reduce((a, b) => a + b, 0);
    }
    // Snap rounding delta on the widest column
    let widestIdx = 0;
    for (let i = 1; i < widths.length; i++) {
      if (widths[i] > widths[widestIdx]) widestIdx = i;
    }
    const finalDiff = totalWidth - widths.reduce((a, b) => a + b, 0);
    widths[widestIdx] = Math.max(minW, widths[widestIdx] + finalDiff);
  }

  return widths;
}

export async function generateStudyNotesPdf(notes: Notes): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const oblique = await doc.embedFont(StandardFonts.HelveticaOblique);

  const pages: PDFPage[] = [];
  let page = doc.addPage([PAGE_W, PAGE_H]);
  pages.push(page);

  // Strict top-edge invariant: cursorY ALWAYS denotes the top Y of the next element
  // and decreases monotonically down each page (never incremented backwards).
  let cursorY = PAGE_H - MARGIN;

  function startNewPage() {
    page = doc.addPage([PAGE_W, PAGE_H]);
    pages.push(page);
    cursorY = PAGE_H - MARGIN;
  }

  function ensureSpace(neededHeight: number): boolean {
    if (cursorY - neededHeight < BOTTOM_LIMIT && cursorY < PAGE_H - MARGIN - 1) {
      startNewPage();
      return true;
    }
    return false;
  }

  function drawWrapped(
    text: string,
    opts: {
      x?: number;
      font: PDFFont;
      size: number;
      color: RGB;
      maxWidth?: number;
      lineHeight?: number;
    },
  ) {
    const x = opts.x ?? MARGIN;
    const maxWidth = opts.maxWidth ?? PAGE_W - MARGIN - x;
    const lineHeight = opts.lineHeight ?? opts.size * 1.38;
    const lines = wrapLines(text, opts.font, opts.size, maxWidth);

    for (const line of lines) {
      ensureSpace(lineHeight);
      if (line.length > 0) {
        page.drawText(line, {
          x,
          y: cursorY - opts.size * 0.82,
          size: opts.size,
          font: opts.font,
          color: opts.color,
        });
      }
      cursorY -= lineHeight;
    }
  }

  function drawHeaderBanner() {
    const padX = 16;
    const padTop = 14;
    const padBottom = 14;
    const innerW = CONTENT_W - padX * 2;
    const totalConcepts = notes.sections.reduce(
      (sum, sec) => sum + sec.concepts.length,
      0,
    );

    const tagText = "SAGE VISUAL STUDY GUIDE";
    const titleLines = wrapLines(notes.title, bold, 16, innerW);
    const overviewLines = wrapLines(notes.overview, regular, 9.8, innerW);
    const statsText = `${notes.sections.length} Topic${notes.sections.length === 1 ? "" : "s"}  |  ${totalConcepts} Concept${totalConcepts === 1 ? "" : "s"}  |  Structured Notes & Visual Diagrams`;

    const tagLH = 12;
    const titleLH = 20;
    const overviewLH = 14;
    const statsLH = 12;

    const bannerH =
      padTop +
      tagLH +
      4 +
      Math.max(1, titleLines.length) * titleLH +
      6 +
      overviewLines.length * overviewLH +
      (overviewLines.length > 0 ? 6 : 0) +
      statsLH +
      padBottom;

    ensureSpace(bannerH + 10);
    const boxTop = cursorY;
    const boxBottom = boxTop - bannerH;

    page.drawRectangle({
      x: MARGIN,
      y: boxBottom,
      width: CONTENT_W,
      height: bannerH,
      color: COLORS.indigoSoft,
      borderColor: COLORS.indigoBorder,
      borderWidth: 1,
    });
    page.drawRectangle({
      x: MARGIN,
      y: boxTop - 4,
      width: CONTENT_W,
      height: 4,
      color: COLORS.indigo,
    });

    let innerY = boxTop - padTop;

    page.drawText(tagText, {
      x: MARGIN + padX,
      y: innerY - 8.5 * 0.82,
      size: 8.5,
      font: bold,
      color: COLORS.indigo,
    });
    innerY -= tagLH + 4;

    for (const line of titleLines) {
      page.drawText(line, {
        x: MARGIN + padX,
        y: innerY - 16 * 0.82,
        size: 16,
        font: bold,
        color: COLORS.textDark,
      });
      innerY -= titleLH;
    }
    innerY -= 6;

    for (const line of overviewLines) {
      if (line) {
        page.drawText(line, {
          x: MARGIN + padX,
          y: innerY - 9.8 * 0.82,
          size: 9.8,
          font: regular,
          color: COLORS.textMuted,
        });
      }
      innerY -= overviewLH;
    }
    if (overviewLines.length > 0) {
      innerY -= 6;
    }

    page.drawText(toWinAnsiSafe(statsText, bold), {
      x: MARGIN + padX,
      y: innerY - 8.5 * 0.82,
      size: 8.5,
      font: bold,
      color: COLORS.indigoDark,
    });

    cursorY = boxBottom - 18;
  }

  function drawDiagram(diagram: VisualDiagram) {
    const kindPrefix =
      diagram.kind === "cycle"
        ? "FEEDBACK CYCLE"
        : diagram.kind === "hierarchy"
          ? "HIERARCHY"
          : "PROCESS FLOW";

    drawWrapped(`${kindPrefix}: ${diagram.title}`, {
      x: MARGIN,
      font: bold,
      size: 10.2,
      color: COLORS.indigoDark,
      maxWidth: CONTENT_W,
      lineHeight: 14.5,
    });
    cursorY -= 4;

    const BOX_W = 390;
    const boxX = MARGIN + (CONTENT_W - BOX_W) / 2;
    const centerX = PAGE_W / 2;
    const textX = boxX + 34;
    const textMaxW = BOX_W - 46;
    const padTop = 9;
    const padBottom = 9;
    const labelLH = 13.5;
    const detailLH = 12;

    const nodes = diagram.nodes;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const nextNode = i < nodes.length - 1 ? nodes[i + 1] : null;
      const hasConnector = Boolean(nextNode);

      const labelLines = wrapLines(node.label, bold, 10, textMaxW);
      const detailLines = node.detail
        ? wrapLines(node.detail, regular, 9, textMaxW)
        : [];

      const labelH = Math.max(1, labelLines.length) * labelLH;
      const detailH =
        detailLines.length > 0 ? 2 + detailLines.length * detailLH : 0;
      const boxH = Math.max(30, padTop + labelH + detailH + padBottom);

      ensureSpace(boxH + (hasConnector ? 26 : 6));

      const boxTop = cursorY;
      const boxBottom = boxTop - boxH;

      page.drawRectangle({
        x: boxX,
        y: boxBottom,
        width: BOX_W,
        height: boxH,
        color: COLORS.white,
        borderColor: COLORS.indigoBorder,
        borderWidth: 1,
      });
      // Left indigo stripe on node card
      page.drawRectangle({
        x: boxX,
        y: boxBottom,
        width: 4,
        height: boxH,
        color: COLORS.indigo,
      });

      // Step badge
      const badgeSize = 16;
      const badgeX = boxX + 11;
      const badgeBottom = boxTop - padTop - badgeSize + 1;
      page.drawRectangle({
        x: badgeX,
        y: badgeBottom,
        width: badgeSize,
        height: badgeSize,
        color: COLORS.indigoSoft,
        borderColor: COLORS.indigoBorder,
        borderWidth: 0.75,
      });
      const stepNum = String(i + 1);
      const stepNumW = bold.widthOfTextAtSize(stepNum, 8.5);
      page.drawText(stepNum, {
        x: badgeX + (badgeSize - stepNumW) / 2,
        y: badgeBottom + (badgeSize - 8.5 * 0.72) / 2,
        size: 8.5,
        font: bold,
        color: COLORS.indigoDark,
      });

      let innerY = boxTop - padTop;
      for (const line of labelLines) {
        page.drawText(line, {
          x: textX,
          y: innerY - 10 * 0.82,
          size: 10,
          font: bold,
          color: COLORS.textDark,
        });
        innerY -= labelLH;
      }
      if (detailLines.length > 0) {
        innerY -= 2;
        for (const line of detailLines) {
          if (line) {
            page.drawText(line, {
              x: textX,
              y: innerY - 9 * 0.82,
              size: 9,
              font: regular,
              color: COLORS.textMuted,
            });
          }
          innerY -= detailLH;
        }
      }

      cursorY = boxBottom;

      if (nextNode) {
        // Dedicated 24pt vertical connector band [cursorY - 24, cursorY]
        const bandTop = cursorY;
        const matchedEdge =
          diagram.edges.find(
            (e) => e.from === node.id && e.to === nextNode.id,
          ) ??
          (diagram.kind === "hierarchy"
            ? diagram.edges.find((e) => e.to === nextNode.id)
            : undefined) ??
          diagram.edges[i];

        // Vertical arrow shaft
        page.drawLine({
          start: { x: centerX, y: bandTop - 3 },
          end: { x: centerX, y: bandTop - 19 },
          thickness: 1.4,
          color: COLORS.indigo,
        });
        // Arrowhead wings ending cleanly at tip (bandTop - 21)
        const tipY = bandTop - 21;
        page.drawLine({
          start: { x: centerX - 4, y: tipY + 5 },
          end: { x: centerX, y: tipY },
          thickness: 1.4,
          color: COLORS.indigo,
        });
        page.drawLine({
          start: { x: centerX + 4, y: tipY + 5 },
          end: { x: centerX, y: tipY },
          thickness: 1.4,
          color: COLORS.indigo,
        });

        const edgeLabel = matchedEdge?.label?.trim();
        if (edgeLabel) {
          const labelX = centerX + 10;
          const maxLabelW = PAGE_W - MARGIN - labelX - 2;
          const safeLabel = truncateToWidth(edgeLabel, oblique, 8.5, maxLabelW);
          if (safeLabel) {
            page.drawText(safeLabel, {
              x: labelX,
              y: bandTop - 14.5,
              size: 8.5,
              font: oblique,
              color: COLORS.indigoDark,
            });
          }
        }

        cursorY -= 24;
      }
    }

    if (diagram.kind === "cycle" && nodes.length >= 2) {
      const closingEdge = diagram.edges.find(
        (e) => e.from === nodes[nodes.length - 1].id && e.to === nodes[0].id,
      );
      const closingText = closingEdge?.label?.trim()
        ? `Loops back to Step 1 (${closingEdge.label.trim()})`
        : "Loops back to Step 1";
      cursorY -= 4;
      const safeLoop = truncateToWidth(closingText, oblique, 8.5, CONTENT_W - 20);
      const loopW = oblique.widthOfTextAtSize(safeLoop, 8.5) + 18;
      ensureSpace(20);
      const pillTop = cursorY;
      const pillBottom = pillTop - 18;
      const pillX = centerX - loopW / 2;
      page.drawRectangle({
        x: pillX,
        y: pillBottom,
        width: loopW,
        height: 18,
        color: COLORS.indigoSoft,
        borderColor: COLORS.indigoBorder,
        borderWidth: 0.75,
      });
      page.drawText(safeLoop, {
        x: pillX + 9,
        y: pillTop - 12.2,
        size: 8.5,
        font: oblique,
        color: COLORS.indigoDark,
      });
      cursorY = pillBottom;
    }

    cursorY -= 12;
  }

  function drawTable(table: StudyTable) {
    if (table.columns.length === 0) return;

    drawWrapped(`TABLE: ${table.title}`, {
      x: MARGIN,
      font: bold,
      size: 10.2,
      color: COLORS.indigoDark,
      maxWidth: CONTENT_W,
      lineHeight: 14.5,
    });
    cursorY -= 4;

    const colWidths = computeColumnWidths(table, CONTENT_W);
    const FONT_SIZE = 8.8;
    const LINE_HEIGHT = 12;
    const PAD_X = 7;
    const PAD_Y = 6;

    interface PreparedRow {
      cells: { lines: string[]; font: PDFFont }[];
      rowH: number;
    }

    function prepareRow(rawCells: string[], isHeader: boolean): PreparedRow {
      let maxLines = 1;
      const cells = colWidths.map((colW, c) => {
        const cellFont = isHeader || c === 0 ? bold : regular;
        const lines = wrapLines(
          rawCells[c] ?? "",
          cellFont,
          FONT_SIZE,
          Math.max(18, colW - PAD_X * 2),
        );
        if (lines.length > maxLines) maxLines = lines.length;
        return { lines, font: cellFont };
      });
      return {
        cells,
        rowH: maxLines * LINE_HEIGHT + PAD_Y * 2,
      };
    }

    function drawPreparedRow(
      prep: PreparedRow,
      isHeader: boolean,
      stripeIndex: number,
    ) {
      const rowTop = cursorY;
      const rowBottom = rowTop - prep.rowH;

      const bgColor = isHeader
        ? COLORS.tableHeaderBg
        : stripeIndex % 2 === 1
          ? COLORS.tableStripeBg
          : COLORS.white;
      const textColor = isHeader ? COLORS.white : COLORS.textDark;

      page.drawRectangle({
        x: MARGIN,
        y: rowBottom,
        width: CONTENT_W,
        height: prep.rowH,
        color: bgColor,
        borderColor: COLORS.border,
        borderWidth: 0.6,
      });

      let colX = MARGIN;
      for (let c = 0; c < colWidths.length; c++) {
        const colW = colWidths[c];
        if (c > 0) {
          page.drawLine({
            start: { x: colX, y: rowTop },
            end: { x: colX, y: rowBottom },
            thickness: 0.6,
            color: isHeader ? COLORS.indigoBorder : COLORS.border,
          });
        }
        const cell = prep.cells[c];
        for (let l = 0; l < cell.lines.length; l++) {
          const line = cell.lines[l];
          if (line) {
            page.drawText(line, {
              x: colX + PAD_X,
              y: rowTop - PAD_Y - FONT_SIZE * 0.82 - l * LINE_HEIGHT,
              size: FONT_SIZE,
              font: cell.font,
              color:
                !isHeader && c === 0 ? COLORS.indigoDark : textColor,
            });
          }
        }
        colX += colW;
      }

      // Advance strictly to rowBottom — zero upward shift
      cursorY = rowBottom;
    }

    const headerPrep = prepareRow(table.columns, true);
    const bodyPreps = table.rows.map((row) => prepareRow(row, false));

    const minInitialSpace =
      headerPrep.rowH + (bodyPreps[0]?.rowH ?? 0);
    ensureSpace(minInitialSpace);
    drawPreparedRow(headerPrep, true, -1);

    for (let r = 0; r < bodyPreps.length; r++) {
      const rowPrep = bodyPreps[r];
      if (cursorY - rowPrep.rowH < BOTTOM_LIMIT) {
        startNewPage();
        if (cursorY - (headerPrep.rowH + rowPrep.rowH) >= BOTTOM_LIMIT) {
          drawPreparedRow(headerPrep, true, -1);
        }
      }
      drawPreparedRow(rowPrep, false, r);
    }

    cursorY -= 12;
  }

  function drawCalloutBox(
    headerLabel: string,
    bodyText: string,
    variant: "formula" | "intuition" | "example",
  ) {
    const style =
      variant === "formula"
        ? {
            bg: COLORS.indigoSoft,
            border: COLORS.indigoBorder,
            accent: COLORS.indigo,
            headerColor: COLORS.indigoDark,
            bodyFont: bold,
          }
        : variant === "intuition"
          ? {
              bg: COLORS.amberSoft,
              border: COLORS.amberBorder,
              accent: COLORS.amberAccent,
              headerColor: COLORS.amberAccent,
              bodyFont: oblique,
            }
          : {
              bg: COLORS.emeraldSoft,
              border: COLORS.emeraldBorder,
              accent: COLORS.emeraldAccent,
              headerColor: COLORS.emeraldAccent,
              bodyFont: regular,
            };

    const padLeft = 12;
    const padRight = 10;
    const padTop = 8;
    const padBottom = 8;
    const headerLH = 12.5;
    const bodyLH = 13;
    const gap = 2;

    const bodyLines = wrapLines(
      bodyText,
      style.bodyFont,
      9.2,
      CONTENT_W - padLeft - padRight,
    );
    if (bodyLines.length === 0) return;

    const boxH = padTop + headerLH + gap + bodyLines.length * bodyLH + padBottom;
    ensureSpace(boxH + 8);

    const boxTop = cursorY;
    const boxBottom = boxTop - boxH;

    page.drawRectangle({
      x: MARGIN,
      y: boxBottom,
      width: CONTENT_W,
      height: boxH,
      color: style.bg,
      borderColor: style.border,
      borderWidth: 0.75,
    });
    page.drawRectangle({
      x: MARGIN,
      y: boxBottom,
      width: 3,
      height: boxH,
      color: style.accent,
    });

    let innerY = boxTop - padTop;
    page.drawText(toWinAnsiSafe(headerLabel, bold), {
      x: MARGIN + padLeft,
      y: innerY - 9 * 0.82,
      size: 9,
      font: bold,
      color: style.headerColor,
    });
    innerY -= headerLH + gap;

    for (const line of bodyLines) {
      if (line) {
        page.drawText(line, {
          x: MARGIN + padLeft,
          y: innerY - 9.2 * 0.82,
          size: 9.2,
          font: style.bodyFont,
          color: COLORS.textDark,
        });
      }
      innerY -= bodyLH;
    }

    cursorY = boxBottom - 8;
  }

  // Render document content
  drawHeaderBanner();

  for (let sIdx = 0; sIdx < notes.sections.length; sIdx++) {
    const section = notes.sections[sIdx];

    // Keep section heading together with at least the start of its content
    ensureSpace(56);

    const badgeText = `SECTION ${sIdx + 1}`;
    const pagesText =
      section.sourcePages.length > 0
        ? `Pages: ${section.sourcePages.join(", ")}`
        : "";
    const metaW = pagesText ? regular.widthOfTextAtSize(pagesText, 8.5) : 0;

    page.drawText(badgeText, {
      x: MARGIN,
      y: cursorY - 8.5 * 0.82,
      size: 8.5,
      font: bold,
      color: COLORS.indigo,
    });
    if (pagesText) {
      page.drawText(pagesText, {
        x: PAGE_W - MARGIN - metaW,
        y: cursorY - 8.5 * 0.82,
        size: 8.5,
        font: regular,
        color: COLORS.textLight,
      });
    }
    cursorY -= 13;

    drawWrapped(section.title, {
      x: MARGIN,
      font: bold,
      size: 13.5,
      color: COLORS.textDark,
      maxWidth: CONTENT_W,
      lineHeight: 17.5,
    });
    cursorY -= 2;

    if (section.summary.trim()) {
      drawWrapped(section.summary, {
        x: MARGIN,
        font: oblique,
        size: 9.4,
        color: COLORS.textMuted,
        maxWidth: CONTENT_W,
        lineHeight: 13.5,
      });
    }

    // Section underline
    cursorY -= 3;
    page.drawLine({
      start: { x: MARGIN, y: cursorY },
      end: { x: PAGE_W - MARGIN, y: cursorY },
      thickness: 1,
      color: COLORS.indigoBorder,
    });
    cursorY -= 12;

    if (section.diagram) {
      drawDiagram(section.diagram);
    }

    if (section.table) {
      drawTable(section.table);
    }

    for (let cIdx = 0; cIdx < section.concepts.length; cIdx++) {
      const concept = section.concepts[cIdx];
      ensureSpace(44);

      const diffTag = `[${concept.difficulty.toUpperCase()}]`;
      const diffW = bold.widthOfTextAtSize(diffTag, 8);
      const tagBoxW = diffW + 10;
      const termLines = wrapLines(
        concept.term,
        bold,
        11.2,
        CONTENT_W - tagBoxW - 10,
      );

      // Draw right-aligned difficulty pill aligned to first line of concept term
      const pillTop = cursorY - 1;
      const pillBottom = pillTop - 14;
      page.drawRectangle({
        x: PAGE_W - MARGIN - tagBoxW,
        y: pillBottom,
        width: tagBoxW,
        height: 14,
        color: COLORS.surface,
        borderColor: COLORS.border,
        borderWidth: 0.75,
      });
      page.drawText(diffTag, {
        x: PAGE_W - MARGIN - tagBoxW + 5,
        y: pillTop - 9.8,
        size: 8,
        font: bold,
        color: COLORS.textMuted,
      });

      for (const line of termLines) {
        ensureSpace(15);
        page.drawText(line, {
          x: MARGIN,
          y: cursorY - 11.2 * 0.82,
          size: 11.2,
          font: bold,
          color: COLORS.indigoDark,
        });
        cursorY -= 15;
      }
      cursorY -= 2;

      drawWrapped(concept.definition, {
        x: MARGIN,
        font: regular,
        size: 9.6,
        color: COLORS.textDark,
        maxWidth: CONTENT_W,
        lineHeight: 13.8,
      });
      cursorY -= 3;

      for (const point of concept.keyPoints) {
        const bulletLines = wrapLines(point, regular, 9.2, CONTENT_W - 18);
        if (bulletLines.length === 0) continue;

        for (let b = 0; b < bulletLines.length; b++) {
          ensureSpace(13);
          const baseline = cursorY - 9.2 * 0.82;
          if (b === 0) {
            page.drawCircle({
              x: MARGIN + 7,
              y: baseline + 3,
              size: 1.8,
              color: COLORS.indigo,
            });
          }
          if (bulletLines[b]) {
            page.drawText(bulletLines[b], {
              x: MARGIN + 16,
              y: baseline,
              size: 9.2,
              font: regular,
              color: COLORS.textDark,
            });
          }
          cursorY -= 13;
        }
      }

      cursorY -= 4;

      if (concept.formula) {
        drawCalloutBox("Formula:", concept.formula, "formula");
      }
      if (concept.intuition) {
        drawCalloutBox("Intuition:", concept.intuition, "intuition");
      }
      if (concept.example) {
        drawCalloutBox("Example:", concept.example, "example");
      }

      if (cIdx < section.concepts.length - 1) {
        cursorY -= 6;
      }
    }

    if (sIdx < notes.sections.length - 1) {
      cursorY -= 12;
    }
  }

  // Draw crisp footers across all generated pages
  const totalPages = pages.length;
  for (let i = 0; i < totalPages; i++) {
    const p = pages[i];
    p.drawLine({
      start: { x: MARGIN, y: 39 },
      end: { x: PAGE_W - MARGIN, y: 39 },
      thickness: 0.6,
      color: COLORS.border,
    });

    const rightText = `Page ${i + 1} of ${totalPages}`;
    const rightW = regular.widthOfTextAtSize(rightText, 8);
    p.drawText(rightText, {
      x: PAGE_W - MARGIN - rightW,
      y: 26,
      size: 8,
      font: regular,
      color: COLORS.textLight,
    });

    const leftText = truncateToWidth(
      `Sage Study Guide  |  ${notes.title}`,
      regular,
      8,
      CONTENT_W - rightW - 16,
    );
    p.drawText(leftText, {
      x: MARGIN,
      y: 26,
      size: 8,
      font: regular,
      color: COLORS.textLight,
    });
  }

  return doc.save();
}
