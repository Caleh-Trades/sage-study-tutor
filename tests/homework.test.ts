import { describe, expect, it } from "vitest";
import type { HomeworkQuestion, Notes } from "@/lib/ai/schemas";
import { computeHomeworkBudget } from "@/lib/homework/budget";
import { computeMastery, scoreMcq } from "@/lib/homework/grading";
import type { ConceptProgress } from "@/lib/lesson/state-machine";

const notes: Notes = {
  title: "Transport",
  overview: "Membrane transport overview",
  sections: [
    {
      id: "s1",
      title: "Passive & Active",
      summary: "Transport basics",
      sourcePages: [1],
      concepts: [
        {
          id: "s1c1",
          term: "Diffusion",
          definition: "High to low concentration",
          keyPoints: ["No ATP"],
          example: null,
          difficulty: "intro",
        },
        {
          id: "s1c2",
          term: "Osmosis",
          definition: "Water movement across membrane",
          keyPoints: ["Semipermeable membrane"],
          example: null,
          difficulty: "core",
        },
        {
          id: "s1c3",
          term: "Active Transport",
          definition: "Requires ATP against gradient",
          keyPoints: ["Uses carrier proteins"],
          example: null,
          difficulty: "core",
        },
      ],
    },
  ],
};

describe("computeHomeworkBudget", () => {
  it("assigns 3 questions to struggled concepts, 2 to skipped, and 1 to mastered", () => {
    const status: Record<string, ConceptProgress> = {
      s1c1: { status: "mastered", attempts: 1, misconceptions: [] },
      s1c2: {
        status: "struggled",
        attempts: 3,
        misconceptions: ["thinks solute moves"],
      },
      s1c3: { status: "skipped", attempts: 0, misconceptions: [] },
    };

    const budget = computeHomeworkBudget(notes, status);
    const counts = Object.fromEntries(
      budget.items.map((it) => [it.conceptId, it.questionCount]),
    );
    expect(counts).toEqual({ s1c1: 1, s1c2: 3, s1c3: 2 });
    expect(budget.totalQuestions).toBe(6);
  });

  it("caps total questions around 12 while scaling down non-struggled concepts first", () => {
    const manyConceptsNotes: Notes = {
      title: "Big Unit",
      overview: "Many topics",
      sections: [
        {
          id: "s1",
          title: "All",
          summary: "All",
          sourcePages: [1],
          concepts: Array.from({ length: 8 }, (_, i) => ({
            id: `s1c${i + 1}`,
            term: `Concept ${i + 1}`,
            definition: "Def",
            keyPoints: ["Point"],
            example: null,
            difficulty: "core" as const,
          })),
        },
      ],
    };

    const status: Record<string, ConceptProgress> = {
      s1c1: { status: "struggled", attempts: 2, misconceptions: ["miss 1"] },
      s1c2: { status: "struggled", attempts: 3, misconceptions: ["miss 2"] },
      s1c3: { status: "skipped", attempts: 0, misconceptions: [] },
      s1c4: { status: "skipped", attempts: 0, misconceptions: [] },
      s1c5: { status: "mastered", attempts: 2, misconceptions: [] },
      s1c6: { status: "mastered", attempts: 1, misconceptions: [] },
      s1c7: { status: "mastered", attempts: 1, misconceptions: [] },
      s1c8: { status: "mastered", attempts: 1, misconceptions: [] },
    };

    const budget = computeHomeworkBudget(manyConceptsNotes, status);
    expect(budget.totalQuestions).toBeLessThanOrEqual(12);
    const s1c1 = budget.items.find((i) => i.conceptId === "s1c1");
    expect(s1c1?.questionCount).toBeGreaterThanOrEqual(2);
  });
});

describe("scoreMcq & computeMastery", () => {
  const mcq: HomeworkQuestion = {
    id: "q1",
    conceptId: "s1c2",
    type: "mcq",
    prompt: "What moves during osmosis?",
    options: [
      "A) Solute particles",
      "B) Water molecules",
      "C) ATP molecules",
      "D) Proteins",
    ],
    answerKey: "B) Water molecules",
    rubric: [],
  };

  it("scores matching option text or option letter as 1 and mismatches as 0", () => {
    expect(scoreMcq(mcq, "B) Water molecules").score).toBe(1);
    expect(scoreMcq(mcq, "Water molecules").score).toBe(1);
    expect(scoreMcq({ ...mcq, answerKey: "B" }, "B) Water molecules").score).toBe(
      1,
    );
    expect(scoreMcq(mcq, "A) Solute particles").score).toBe(0);
    expect(scoreMcq(mcq, "").score).toBe(0);
  });

  it("aggregates per-concept mastery, overall mastery, and weakConceptIds", () => {
    const q1 = { ...mcq, id: "q1", conceptId: "s1c1" };
    const q2: HomeworkQuestion = {
      id: "q2",
      conceptId: "s1c2",
      type: "short",
      prompt: "Explain osmosis",
      options: null,
      answerKey: "Water crosses membrane",
      rubric: ["Mentions water", "Mentions semipermeable membrane"],
    };
    const q3: HomeworkQuestion = {
      id: "q3",
      conceptId: "s1c2",
      type: "applied",
      prompt: "Cell in salt water",
      options: null,
      answerKey: "Water leaves cell",
      rubric: ["Water exits"],
    };

    const grades = {
      q1: {
        questionId: "q1",
        score: 1,
        feedback: "Great",
        correctAnswerExplanation: null,
        studentAnswer: "B) Water molecules",
        autoGraded: true,
      },
      q2: {
        questionId: "q2",
        score: 0.5,
        feedback: "Partial",
        correctAnswerExplanation: "Mention membrane",
        studentAnswer: "Water moves",
        autoGraded: false,
      },
      q3: {
        questionId: "q3",
        score: 0.5,
        feedback: "Partial",
        correctAnswerExplanation: "Cell shrinks",
        studentAnswer: "Salt enters",
        autoGraded: false,
      },
    };

    const result = computeMastery(notes, [q1, q2, q3], grades, {
      s1c2: {
        status: "struggled",
        attempts: 2,
        misconceptions: ["thinks solute moves"],
      },
    });

    expect(result.conceptMastery).toHaveLength(2);
    expect(result.conceptMastery[0]).toMatchObject({
      conceptId: "s1c1",
      scorePercent: 100,
      status: "mastered",
    });
    expect(result.conceptMastery[1]).toMatchObject({
      conceptId: "s1c2",
      scorePercent: 50,
      status: "needs_review",
      struggledInLesson: true,
    });
    expect(result.overallScore).toBe(75);
    expect(result.weakConceptIds).toEqual(["s1c2"]);
  });
});
