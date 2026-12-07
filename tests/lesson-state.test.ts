import { describe, expect, it } from "vitest";
import type { Notes } from "@/lib/ai/schemas";
import { buildTutorSystemPrompt } from "@/lib/lesson/context-builder";
import {
  advanceConcept,
  computeProgress,
  createInitialLessonState,
  filterNotesByConcepts,
  getCurrentConcept,
  recordAnswer,
} from "@/lib/lesson/state-machine";

const sampleNotes: Notes = {
  title: "Cell Transport",
  overview: "How molecules cross biological membranes.",
  sections: [
    {
      id: "s1",
      title: "Passive Transport",
      summary: "Movement down a concentration gradient without energy.",
      sourcePages: [1, 2],
      concepts: [
        {
          id: "s1c1",
          term: "Diffusion",
          definition: "Net movement of particles from high to low concentration.",
          keyPoints: ["Driven by random thermal motion", "Requires no ATP"],
          example: "Food coloring spreading in water",
          difficulty: "intro",
        },
        {
          id: "s1c2",
          term: "Osmosis",
          definition: "Diffusion of water across a selectively permeable membrane.",
          keyPoints: [
            "Moves toward higher solute concentration",
            "Affects cell turgor and volume",
          ],
          example: null,
          difficulty: "core",
        },
      ],
    },
    {
      id: "s2",
      title: "Active Transport",
      summary: "Movement against a gradient using cellular energy.",
      sourcePages: [3],
      concepts: [
        {
          id: "s2c1",
          term: "Sodium-Potassium Pump",
          definition: "Uses ATP to pump 3 Na+ out and 2 K+ into the cell.",
          keyPoints: ["Requires ATP", "Maintains resting membrane potential"],
          example: "Nerve cells resetting ion gradients",
          difficulty: "advanced",
        },
      ],
    },
  ],
};

describe("lesson state machine", () => {
  it("initializes cursor at s1c1 with all concepts pending", () => {
    const state = createInitialLessonState(sampleNotes);
    expect(state.cursor).toEqual({ sectionIdx: 0, conceptIdx: 0 });
    expect(state.phase).toBe("explaining");
    expect(Object.keys(state.conceptStatus)).toEqual(["s1c1", "s1c2", "s2c1"]);
    expect(state.conceptStatus.s1c1).toEqual({
      status: "pending",
      attempts: 0,
      misconceptions: [],
    });
    expect(getCurrentConcept(sampleNotes, state.cursor)?.concept.id).toBe("s1c1");
  });

  it("marks first-try correct answer as mastered and advances across section boundaries", () => {
    let state = createInitialLessonState(sampleNotes);

    const res1 = recordAnswer(state, sampleNotes, {
      conceptId: "s1c1",
      verdict: "correct",
      misconception: null,
    });
    expect(res1.maxAttemptsReached).toBe(false);
    expect(res1.state.conceptStatus.s1c1.status).toBe("mastered");
    expect(res1.state.conceptStatus.s1c1.attempts).toBe(1);

    state = advanceConcept(res1.state, sampleNotes, "mastered");
    expect(state.cursor).toEqual({ sectionIdx: 0, conceptIdx: 1 });
    expect(state.phase).toBe("explaining");

    // Advance across section boundary (s1c2 -> s2c1)
    state = advanceConcept(state, sampleNotes, "skipped");
    expect(state.conceptStatus.s1c2.status).toBe("skipped");
    expect(state.cursor).toEqual({ sectionIdx: 1, conceptIdx: 0 });
    expect(getCurrentConcept(sampleNotes, state.cursor)?.concept.id).toBe("s2c1");

    // Advance past the final concept
    const finalRes = recordAnswer(state, sampleNotes, {
      conceptId: "s2c1",
      verdict: "correct",
    });
    state = advanceConcept(finalRes.state, sampleNotes, "mastered");
    expect(state.phase).toBe("complete");
    expect(state.conceptStatus.s2c1.status).toBe("mastered");
    expect(computeProgress(state, sampleNotes)).toMatchObject({
      completedCount: 3,
      totalConcepts: 3,
      percent: 100,
      masteredCount: 2,
      skippedCount: 1,
    });
  });

  it("logs misconceptions, enforces 3-attempt cap, and keeps struggled status even after eventual success", () => {
    let state = createInitialLessonState(sampleNotes);

    const attempt1 = recordAnswer(state, sampleNotes, {
      conceptId: "wrong-id-ignored",
      verdict: "incorrect",
      misconception: "thinks diffusion requires ATP",
    });
    expect(attempt1.maxAttemptsReached).toBe(false);
    expect(attempt1.state.phase).toBe("remediating");
    expect(attempt1.state.conceptStatus.s1c1).toEqual({
      status: "struggled",
      attempts: 1,
      misconceptions: ["thinks diffusion requires ATP"],
    });

    const attempt2 = recordAnswer(attempt1.state, sampleNotes, {
      verdict: "partial",
      misconception: "unsure about direction of gradient",
    });
    expect(attempt2.maxAttemptsReached).toBe(false);
    expect(attempt2.state.conceptStatus.s1c1.attempts).toBe(2);

    const attempt3 = recordAnswer(attempt2.state, sampleNotes, {
      verdict: "incorrect",
      misconception: "confuses high vs low concentration",
    });
    expect(attempt3.maxAttemptsReached).toBe(true);
    expect(attempt3.state.conceptStatus.s1c1.attempts).toBe(3);

    state = advanceConcept(attempt3.state, sampleNotes, "max_attempts");
    expect(state.conceptStatus.s1c1.status).toBe("struggled");
    expect(state.cursor).toEqual({ sectionIdx: 0, conceptIdx: 1 });

    // If a student misses attempt 1 on s1c2 then succeeds on attempt 2, s1c2 stays "struggled" for homework weighting
    const s1c2Miss = recordAnswer(state, sampleNotes, {
      verdict: "incorrect",
      misconception: "thinks solute moves instead of water",
    });
    const s1c2Recover = recordAnswer(s1c2Miss.state, sampleNotes, {
      verdict: "correct",
    });
    expect(s1c2Recover.state.conceptStatus.s1c2.status).toBe("struggled");
  });

  it("filters notes to weak concepts for focused review", () => {
    const filtered = filterNotesByConcepts(sampleNotes, ["s1c2", "s2c1"]);
    expect(filtered.sections.map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(filtered.sections[0].concepts.map((c) => c.id)).toEqual(["s1c2"]);
    expect(filtered.sections[1].concepts.map((c) => c.id)).toEqual(["s2c1"]);
  });
});

describe("buildTutorSystemPrompt", () => {
  it("injects outline, current concept details, and struggled concepts with misconceptions", () => {
    let state = createInitialLessonState(sampleNotes);
    state = recordAnswer(state, sampleNotes, {
      verdict: "incorrect",
      misconception: "confuses diffusion with active transport",
    }).state;
    state = advanceConcept(state, sampleNotes, "max_attempts");

    const prompt = buildTutorSystemPrompt(sampleNotes, state);
    expect(prompt).toContain("Progress: concept 2 of 3 — Section \"Passive Transport\"");
    expect(prompt).toContain("ID: s1c2");
    expect(prompt).toContain("Term: Osmosis");
    expect(prompt).toContain("Affects cell turgor and volume");
    expect(prompt).toContain(
      "- Diffusion (s1c1): confuses diffusion with active transport",
    );
    expect(prompt).toContain("⚠ s1c1 Diffusion | ▶ s1c2 Osmosis | · s2c1 Sodium-Potassium Pump");
  });
});
