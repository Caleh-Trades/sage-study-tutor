import type { Notes } from "@/lib/ai/schemas";
import {
  flattenConcepts,
  type ConceptProgress,
} from "@/lib/lesson/state-machine";

export interface HomeworkBudgetItem {
  conceptId: string;
  term: string;
  sectionTitle: string;
  definition: string;
  keyPoints: string[];
  example: string | null;
  questionCount: number;
  struggled: boolean;
  misconceptions: string[];
}

export interface HomeworkBudget {
  items: HomeworkBudgetItem[];
  totalQuestions: number;
}

const MAX_TOTAL_QUESTIONS = 12;

export function computeHomeworkBudget(
  notes: Notes,
  conceptStatus: Record<string, ConceptProgress>,
): HomeworkBudget {
  const flat = flattenConcepts(notes);
  if (flat.length === 0) {
    return { items: [], totalQuestions: 0 };
  }

  const items: HomeworkBudgetItem[] = flat.map(({ section, concept }) => {
    const progress = conceptStatus[concept.id];
    const struggled = Boolean(
      progress &&
        (progress.status === "struggled" || progress.misconceptions.length > 0),
    );
    let questionCount = 1;
    if (struggled) {
      questionCount = 3;
    } else if (
      progress &&
      (progress.status === "skipped" || progress.attempts >= 2)
    ) {
      questionCount = 2;
    }

    return {
      conceptId: concept.id,
      term: concept.term,
      sectionTitle: section.title,
      definition: concept.definition,
      keyPoints: concept.keyPoints,
      example: concept.example,
      questionCount,
      struggled,
      misconceptions: progress?.misconceptions ?? [],
    };
  });

  let total = items.reduce((sum, it) => sum + it.questionCount, 0);

  // Scale down non-struggled concepts with >1 question first.
  while (total > MAX_TOTAL_QUESTIONS) {
    const candidate = items.find((it) => !it.struggled && it.questionCount > 1);
    if (!candidate) break;
    candidate.questionCount--;
    total--;
  }

  // Next, scale down struggled concepts from 3 -> 2 if still over budget.
  while (total > MAX_TOTAL_QUESTIONS) {
    const candidate = items.find((it) => it.struggled && it.questionCount > 2);
    if (!candidate) break;
    candidate.questionCount--;
    total--;
  }

  // If a very large lesson has > 12 concepts, drop non-struggled concepts from the end.
  while (total > MAX_TOTAL_QUESTIONS) {
    const candidate = [...items]
      .reverse()
      .find((it) => !it.struggled && it.questionCount > 0);
    if (!candidate) break;
    candidate.questionCount--;
    total--;
  }

  return {
    items: items.filter((it) => it.questionCount > 0),
    totalQuestions: items.reduce((sum, it) => sum + it.questionCount, 0),
  };
}
