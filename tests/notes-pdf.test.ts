import { extractTextItems, getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";
import { sanitizeSvg } from "@/components/visuals/TutorVisualCard";
import type { Notes } from "@/lib/ai/schemas";
import { cleanTextForSpeech } from "@/lib/handlers/tts";
import { extractPdf } from "@/lib/pdf/extract";
import { generateStudyNotesPdf, toWinAnsiSafe } from "@/lib/pdf/notes-pdf";
import { boxesOverlap, solveSvgLayout } from "@/lib/visuals/svg-deoverlap";

describe("generateStudyNotesPdf", () => {
  it("sanitizes non-WinAnsi Unicode characters cleanly", () => {
    const cleaned = toWinAnsiSafe("A → B — “quoted” α ≤ β H₂O 🚀");
    expect(cleaned).toContain("A -> B -- \"quoted\"");
    expect(cleaned).toContain("alpha <= beta H2O");
    expect(toWinAnsiSafe("ΔP = Ps − Pd")).toBe("Delta P = Ps - Pd");
  });

  it("renders multi-section study notes with diagrams, tables, formulas, and intuition into a valid extractable PDF", async () => {
    const notes: Notes = {
      title: "Regulation of Blood Pressure — Visual Study Guide",
      overview:
        "How cardiac output, vascular resistance, and baroreceptors regulate arterial pressure.",
      sections: [
        {
          id: "s1",
          title: "Pressure, Perfusion, and Mean Arterial Pressure",
          summary: "Blood flow follows pressure gradients from arteries to veins.",
          sourcePages: [1, 2],
          diagram: {
            kind: "flow",
            title: "Perfusion Driving Pressure",
            nodes: [
              { id: "n1", label: "Arterial Pressure", detail: "High (~90 mm Hg)" },
              { id: "n2", label: "Organ Capillary Bed", detail: "Delivers O2" },
              { id: "n3", label: "Venous Pressure", detail: "Low (~2 mm Hg)" },
            ],
            edges: [
              { from: "n1", to: "n2", label: "Drives flow" },
              { from: "n2", to: "n3", label: "Returns to heart" },
            ],
          },
          table: {
            title: "Pressures Across the Cardiac Cycle",
            columns: ["Metric", "Definition", "Typical Value"],
            rows: [
              ["Systolic (Ps)", "Peak arterial pressure during ejection", "120 mm Hg"],
              ["Diastolic (Pd)", "Lowest pressure during relaxation", "80 mm Hg"],
              ["MAP", "Average arterial pressure per cycle", "93 mm Hg"],
            ],
          },
          concepts: [
            {
              id: "s1c1",
              term: "Mean Arterial Pressure (MAP)",
              definition:
                "The average arterial pressure over one cardiac cycle that drives blood flow to organs.",
              keyPoints: [
                "Reflects organ perfusion pressure",
                "Closer to diastolic pressure because diastole lasts longer",
              ],
              formula: "MAP ≈ Pd + 1/3(Ps - Pd)",
              intuition:
                "Think of MAP as the average water pressure in a garden hose across one full pump cycle.",
              example: "BP 120/80 mm Hg → MAP ≈ 80 + 1/3(40) ≈ 93 mm Hg",
              difficulty: "core",
            },
          ],
        },
        {
          id: "s2",
          title: "Baroreceptor Reflex Cycle",
          summary: "Rapid negative-feedback control of beat-to-beat blood pressure.",
          sourcePages: [3],
          diagram: {
            kind: "cycle",
            title: "Baroreceptor Negative Feedback",
            nodes: [
              { id: "a", label: "BP Rises", detail: "Arteries stretch" },
              { id: "b", label: "Baroreceptors Fire", detail: "Signal brainstem" },
              { id: "c", label: "Heart Rate Drops", detail: "Vessels dilate" },
            ],
            edges: [
              { from: "a", to: "b", label: "Triggers" },
              { from: "b", to: "c", label: "Parasympathetic" },
              { from: "c", to: "a", label: "Restores BP" },
            ],
          },
          table: null,
          concepts: Array.from({ length: 8 }, (_, idx) => ({
            id: `s2c${idx + 1}`,
            term: `Reflex Step ${idx + 1}`,
            definition: `Autonomic adjustment mechanism ${idx + 1} maintaining steady perfusion.`,
            keyPoints: ["Acts within seconds", "Balances sympathetic vs parasympathetic output"],
            formula: null,
            intuition: "Like a thermostat dialing heat down when a room gets too warm.",
            example: null,
            difficulty: "intro" as const,
          })),
        },
      ],
    };

    const bytes = await generateStudyNotesPdf(notes);
    expect(bytes.length).toBeGreaterThan(1500);
    expect(new TextDecoder("latin1").decode(bytes.subarray(0, 5))).toBe("%PDF-");

    const extracted = await extractPdf(bytes);
    expect(extracted.totalPages).toBeGreaterThanOrEqual(2);
    const fullText = extracted.pages
      .map((p) => p.lines.map((l) => l.text).join("\n"))
      .join("\n");
    expect(fullText).toContain("Regulation of Blood Pressure");
    expect(fullText).toContain("PROCESS FLOW: Perfusion Driving Pressure");
    expect(fullText).toContain("TABLE: Pressures Across the Cardiac Cycle");
    expect(fullText).toContain("Formula:");
    expect(fullText).toContain("Intuition:");
    expect(fullText).toContain("Page 1 of");
  });
});

describe("visual SVG sanitizer & speech cleaner", () => {
  it("strips scripts and event handlers from inline SVG sketches", () => {
    const clean = sanitizeSvg(
      `<svg viewBox="0 0 420 220" onload="alert(1)"><script>alert(2)</script><rect x="10" y="10" width="80" height="40" onclick="evil()"/><text x="20" y="30">MAP</text></svg>`,
    );
    expect(clean).not.toBeNull();
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onload");
    expect(clean).not.toContain("onclick");
    expect(clean).toContain("<rect");
  });

  it("cleans markdown and math symbols for natural voice-over", () => {
    const spoken = cleanTextForSpeech("**MAP** ≈ 93 mm Hg → ____");
    expect(spoken).toBe("MAP is approximately 93 mm Hg leads to blank");
  });

  it("produces zero overlapping text bounding boxes across diagrams, tables, bullets, and callouts", async () => {
    const richNotes: Notes = {
      title:
        "Comprehensive Hemodynamics, Mean Arterial Pressure, and Baroreceptor Control Study Guide",
      overview:
        "Detailed review of systemic blood pressure generation, pulsatile arterial waveforms, organ perfusion gradients, and rapid autonomic feedback regulation across multiple cardiac cycles.",
      sections: [
        {
          id: "s1",
          title: "Arterial Pressure Gradients and Cardiac Cycle Waveforms",
          summary:
            "Ventricular ejection generates peak systolic pressure while elastic arterial recoil sustains diastolic flow.",
          sourcePages: [1, 2, 3],
          diagram: {
            kind: "flow",
            title: "Perfusion Driving Pressure Cascade",
            nodes: [
              {
                id: "n1",
                label: "Left Ventricular Contraction & Aortic Ejection",
                detail: "Raises aortic pressure sharply toward peak systolic levels (Ps ~ 120 mm Hg).",
              },
              {
                id: "n2",
                label: "Elastic Recoil of Large Conduit Arteries",
                detail: "Stores stroke energy and maintains continuous distal blood flow during diastole.",
              },
              {
                id: "n3",
                label: "Arteriolar Resistance & Organ Capillary Exchange",
                detail: "Major pressure drop DeltaP = MAP - CVP drives steady nutrient delivery.",
              },
              {
                id: "n4",
                label: "Systemic Venous Return to Right Atrium",
                detail: "Low central venous pressure (~2 mm Hg) completes the forward circuit.",
              },
            ],
            edges: [
              { from: "n1", to: "n2", label: "ejects blood -> raises Ps" },
              { from: "n2", to: "n3", label: "elastic walls store pressure" },
              { from: "n3", to: "n4", label: "drives perfusion across beds" },
            ],
          },
          table: {
            title: "Pressures and Haemodynamic Definitions Across One Cardiac Cycle",
            columns: ["Metric", "Physiological Meaning & Determinants", "Typical Adult Range"],
            rows: [
              [
                "Systolic Arterial Pressure (Ps)",
                "Peak arterial pressure generated during rapid ventricular ejection into compliant large arteries",
                "110 - 125 mm Hg (resting young adult)",
              ],
              [
                "Diastolic Arterial Pressure (Pd)",
                "Minimum arterial pressure reached just prior to aortic valve opening during ventricular relaxation",
                "70 - 85 mm Hg (governed by SVR)",
              ],
              [
                "Pulse Pressure (Ps - Pd)",
                "Difference between systolic peak and diastolic trough reflecting stroke volume and stiffness",
                "35 - 45 mm Hg normal pulse amplitude",
              ],
              [
                "Mean Arterial Pressure (MAP)",
                "Time-weighted average arterial driving pressure across one full cardiac cycle",
                "85 - 95 mm Hg required for organ perfusion",
              ],
            ],
          },
          concepts: [
            {
              id: "s1c1",
              term: "Mean Arterial Pressure (MAP) & Diastolic Weighting",
              definition:
                "At normal resting heart rates, diastole occupies roughly two-thirds of each cardiac cycle while systole occupies one-third.",
              keyPoints: [
                "Because the ventricle spends twice as long in diastole, MAP sits closer to Pd than Ps.",
                "ΔP between mean arterial pressure and central venous pressure determines total systemic perfusion.",
              ],
              formula: "MAP ≈ Pd + 1/3(Ps - Pd), with perfusion gradient ΔP = MAP - CVP",
              intuition:
                "Picture a water pump blasting for one second then resting two seconds while elastic pipes keep water pushing forward.",
              example: "At 120/80 mm Hg: MAP ≈ 80 + 1/3(120 - 80) = 93.3 mm Hg",
              difficulty: "core",
            },
          ],
        },
        {
          id: "s2",
          title: "Baroreceptor Negative-Feedback Reflex Loop",
          summary:
            "Carotid sinus and aortic arch stretch receptors stabilize arterial pressure within seconds.",
          sourcePages: [4, 5],
          diagram: {
            kind: "cycle",
            title: "Short-Term Autonomic Blood Pressure Homeostasis",
            nodes: [
              { id: "c1", label: "Arterial Wall Stretch Increases", detail: "Sudden rise in MAP stretches baroreceptors" },
              { id: "c2", label: "CN IX & X Firing Rate Rises", detail: "Action potentials travel to medullary NTS" },
              { id: "c3", label: "Vagal Outflow Up / Sympathetic Down", detail: "Heart rate & systemic arteriolar tone decrease" },
              { id: "c4", label: "MAP Normalized Back to Setpoint", detail: "Cardiac output and SVR fall together" },
            ],
            edges: [
              { from: "c1", to: "c2", label: "depolarizes stretch channels" },
              { from: "c2", to: "c3", label: "inhibits vasomotor center" },
              { from: "c3", to: "c4", label: "lowers CO and SVR" },
              { from: "c4", to: "c1", label: "restores baseline stretch" },
            ],
          },
          table: null,
          concepts: Array.from({ length: 6 }, (_, i) => ({
            id: `s2c${i + 1}`,
            term: `Autonomic Reflex Stage ${i + 1}`,
            definition: `Sequential autonomic effector step ${i + 1} stabilizing mean perfusion across posture shifts.`,
            keyPoints: [
              "Carotid sinus baroreceptors buffer sudden orthostatic drops when standing.",
              "Decreased firing triggers sympathetic vasoconstriction within two beats.",
            ],
            formula: "MAP = Cardiac Output × Total Peripheral Resistance",
            intuition: "Like cruise control applying throttle uphill and easing off downhill.",
            example: null,
            difficulty: "advanced" as const,
          })),
        },
      ],
    };

    const bytes = await generateStudyNotesPdf(richNotes);
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    try {
      const { totalPages, items } = await extractTextItems(pdf);
      expect(totalPages).toBeGreaterThanOrEqual(2);

      const collisions: string[] = [];
      for (let pIdx = 0; pIdx < items.length; pIdx++) {
        const pageItems = items[pIdx].filter((it) => it.str.trim().length > 0 && it.width > 0);
        for (let i = 0; i < pageItems.length; i++) {
          const a = pageItems[i];
          const aH = Math.max(a.height, a.fontSize * 0.85);
          for (let j = i + 1; j < pageItems.length; j++) {
            const b = pageItems[j];
            const bH = Math.max(b.height, b.fontSize * 0.85);
            const ovX =
              Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
            const ovY =
              Math.min(a.y + aH, b.y + bH) - Math.max(a.y, b.y);
            if (ovX > 2 && ovY > 2.5) {
              collisions.push(
                `p${pIdx + 1}: "${a.str}" (${a.x.toFixed(1)},${a.y.toFixed(1)} ${a.width.toFixed(1)}x${aH.toFixed(1)}) vs "${b.str}" (${b.x.toFixed(1)},${b.y.toFixed(1)} ${b.width.toFixed(1)}x${bH.toFixed(1)}) [ov=${ovX.toFixed(1)}x${ovY.toFixed(1)}]`,
              );
            }
          }
        }
      }

      expect(collisions).toEqual([]);
    } finally {
      await pdf.cleanup();
    }
  });

  it("de-overlaps crowded tutor chat SVG sketches (axis titles, tick labels, formula boxes, and nearby labels)", () => {
    const patch = solveSvgLayout({
      viewBox: { x: 0, y: 0, width: 420, height: 220 },
      lines: [
        // Vertical Y-axis at x=82 from y=60..190
        { x1: 82, y1: 60, x2: 82, y2: 190, dashed: false },
        // Solid horizontal X-axis at y=190 from x=82..390
        { x1: 82, y1: 190, x2: 390, y2: 190, dashed: false },
        // Dashed MAP line
        { x1: 82, y1: 120, x2: 390, y2: 120, dashed: true },
      ],
      rects: [
        { id: "formula-box", bbox: { x: 220, y: 38, width: 145, height: 34 } },
      ],
      texts: [
        // "Pressure" overlapping top of Y-axis
        { id: "t-pressure", bbox: { x: 58, y: 53, width: 48, height: 14 } },
        // Left Y-axis ticks without text-anchor="end", crossing Y-axis x=82
        { id: "t-map93", bbox: { x: 58, y: 112, width: 54, height: 14 } },
        { id: "t-dias80", bbox: { x: 58, y: 136, width: 66, height: 14 } },
        // Label overlapping left edge of cyan formula box
        { id: "t-avg", bbox: { x: 125, y: 54, width: 130, height: 14 } },
        // Label centered inside cyan formula box
        { id: "t-formula", bbox: { x: 226, y: 48, width: 134, height: 14 } },
        // Peak dot label
        { id: "t-sys", bbox: { x: 112, y: 74, width: 66, height: 14 } },
        // X-axis label
        { id: "t-time", bbox: { x: 365, y: 196, width: 32, height: 14 } },
      ],
      pointObstacles: [{ x: 141, y: 92, width: 8, height: 8 }],
      otherBounds: [],
    });

    const shiftBox = (id: string, orig: { x: number; y: number; width: number; height: number }) => {
      const s = patch.textShifts[id] ?? { dx: 0, dy: 0 };
      return { x: orig.x + s.dx, y: orig.y + s.dy, width: orig.width, height: orig.height };
    };

    const pressure = shiftBox("t-pressure", { x: 58, y: 53, width: 48, height: 14 });
    const map93 = shiftBox("t-map93", { x: 58, y: 112, width: 54, height: 14 });
    const dias80 = shiftBox("t-dias80", { x: 58, y: 136, width: 66, height: 14 });
    const avg = shiftBox("t-avg", { x: 125, y: 54, width: 130, height: 14 });
    const formulaText = shiftBox("t-formula", { x: 226, y: 48, width: 134, height: 14 });
    const sys = shiftBox("t-sys", { x: 112, y: 74, width: 66, height: 14 });
    const time = shiftBox("t-time", { x: 365, y: 196, width: 32, height: 14 });
    const formulaBox = patch.rectUpdates["formula-box"];

    // 1. Formula text remains cleanly framed inside its expanded callout box
    expect(formulaBox).toBeDefined();
    expect(formulaBox.x).toBeLessThanOrEqual(formulaText.x);
    expect(formulaBox.x + formulaBox.width).toBeGreaterThanOrEqual(
      formulaText.x + formulaText.width,
    );
    expect(formulaBox.y).toBeLessThanOrEqual(formulaText.y);
    expect(formulaBox.y + formulaBox.height).toBeGreaterThanOrEqual(
      formulaText.y + formulaText.height,
    );

    // 2. Zero vertical-axis crossings for standalone labels
    const yAxisBand = { x: 78, y: 57, width: 8, height: 136 };
    for (const label of [pressure, map93, dias80, avg, sys, time]) {
      expect(boxesOverlap(label, yAxisBand)).toBe(false);
    }

    // 3. Zero pairwise collisions across all labels and callout boxes
    const items = [pressure, map93, dias80, avg, sys, time, formulaBox];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        expect(boxesOverlap(items[i], items[j], 1)).toBe(false);
      }
    }

    // 4. Expanded viewBox encloses every shifted element without edge clipping
    const vb = patch.viewBox;
    for (const box of [...items, formulaText]) {
      expect(vb.x).toBeLessThanOrEqual(box.x);
      expect(vb.y).toBeLessThanOrEqual(box.y);
      expect(vb.x + vb.width).toBeGreaterThanOrEqual(box.x + box.width);
      expect(vb.y + vb.height).toBeGreaterThanOrEqual(box.y + box.height);
    }
  });
});
