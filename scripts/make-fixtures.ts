/**
 * Generates test PDFs in tests/fixtures:
 *  - textbook.pdf: numbered headings, larger heading fonts, running header + page numbers
 *  - slides.pdf:   one big title per page, short bullets
 *  - scanned.pdf:  no text layer at all
 */
import { mkdir, writeFile } from "node:fs/promises";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const lorem = (topic: string, n: number) =>
  Array.from(
    { length: n },
    (_, i) =>
      `Sentence ${i + 1} about ${topic}: cells regulate this process carefully to maintain homeostasis.`,
  );

async function textbook() {
  const doc = await PDFDocument.create();
  const body = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sections = [
    ["Chapter 3", "Cell Transport"],
    ["3.1 Diffusion", null],
    ["3.2 Osmosis", null],
    ["3.3 Active Transport", null],
  ] as const;
  let pageNo = 0;
  for (const [h, sub] of sections) {
    for (let k = 0; k < 2; k++) {
      const page = doc.addPage([612, 792]);
      pageNo++;
      let y = 750;
      page.drawText("BIOLOGY 101 — Course Reader", { x: 50, y: 770, size: 9, font: body });
      if (k === 0) {
        page.drawText(h, { x: 50, y, size: sub ? 22 : 16, font: bold });
        y -= 28;
        if (sub) {
          page.drawText(sub, { x: 50, y, size: 22, font: bold });
          y -= 30;
        }
      }
      for (const line of lorem(h, 30)) {
        page.drawText(line, { x: 50, y, size: 11, font: body, color: rgb(0, 0, 0) });
        y -= 15;
        if (y < 60) break;
      }
      page.drawText(String(pageNo), { x: 300, y: 30, size: 9, font: body });
    }
  }
  return doc.save();
}

async function slides() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const titles = ["Supply and Demand", "The Demand Curve", "Elasticity", "Market Equilibrium"];
  for (const t of titles) {
    const page = doc.addPage([960, 540]);
    page.drawText(t, { x: 40, y: 470, size: 36, font });
    ["Key idea one", "Key idea two", "Worked example"].forEach((b, i) =>
      page.drawText(`• ${b} for ${t.toLowerCase()}`, { x: 60, y: 400 - i * 40, size: 20, font }),
    );
  }
  return doc.save();
}

async function scanned() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  page.drawRectangle({ x: 50, y: 50, width: 500, height: 680, color: rgb(0.9, 0.9, 0.9) });
  return doc.save();
}

async function main() {
  await mkdir("tests/fixtures", { recursive: true });
  await writeFile("tests/fixtures/textbook.pdf", await textbook());
  await writeFile("tests/fixtures/slides.pdf", await slides());
  await writeFile("tests/fixtures/scanned.pdf", await scanned());
  console.log("Wrote tests/fixtures/{textbook,slides,scanned}.pdf");
}

main();
