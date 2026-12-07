import type { UIMessage } from "ai";
import type { Concept, Notes, NoteSection } from "@/lib/ai/schemas";

export interface LessonCursor {
  sectionIdx: number;
  conceptIdx: number;
}

export type LessonPhase =
  | "explaining"
  | "checking"
  | "remediating"
  | "complete";

export type ConceptStatusValue =
  | "pending"
  | "mastered"
  | "struggled"
  | "skipped";

export interface ConceptProgress {
  status: ConceptStatusValue;
  attempts: number;
  misconceptions: string[];
}

export interface LessonState {
  cursor: LessonCursor;
  phase: LessonPhase;
  conceptStatus: Record<string, ConceptProgress>;
}

export type LessonMessageMetadata = {
  lessonState?: LessonState;
};

export type LessonMessageRecord = UIMessage<LessonMessageMetadata>;

export interface FlattenedConcept {
  sectionIdx: number;
  conceptIdx: number;
  number: number; // 1-based position in the lesson
  section: NoteSection;
  concept: Concept;
}

export function flattenConcepts(notes: Notes): FlattenedConcept[] {
  const flat: FlattenedConcept[] = [];
  let number = 1;
  notes.sections.forEach((section, sectionIdx) => {
    section.concepts.forEach((concept, conceptIdx) => {
      flat.push({ sectionIdx, conceptIdx, number: number++, section, concept });
    });
  });
  return flat;
}

export function createInitialLessonState(notes: Notes): LessonState {
  const conceptStatus: Record<string, ConceptProgress> = {};
  for (const { concept } of flattenConcepts(notes)) {
    conceptStatus[concept.id] = {
      status: "pending",
      attempts: 0,
      misconceptions: [],
    };
  }
  return {
    cursor: { sectionIdx: 0, conceptIdx: 0 },
    phase: flattenConcepts(notes).length === 0 ? "complete" : "explaining",
    conceptStatus,
  };
}

export function getCurrentConcept(
  notes: Notes,
  cursor: LessonCursor,
): (FlattenedConcept & { totalConcepts: number }) | null {
  const flat = flattenConcepts(notes);
  if (flat.length === 0) return null;
  const match = flat.find(
    (item) =>
      item.sectionIdx === cursor.sectionIdx &&
      item.conceptIdx === cursor.conceptIdx,
  );
  if (!match) return null;
  return { ...match, totalConcepts: flat.length };
}

export function recordAnswer(
  state: LessonState,
  notes: Notes,
  input: {
    conceptId?: string;
    verdict: "correct" | "partial" | "incorrect";
    misconception?: string | null;
  },
): { state: LessonState; maxAttemptsReached: boolean } {
  if (state.phase === "complete") {
    return { state, maxAttemptsReached: false };
  }

  const current = getCurrentConcept(notes, state.cursor);
  if (!current) {
    return { state, maxAttemptsReached: false };
  }

  const targetId = current.concept.id;
  const prev = state.conceptStatus[targetId] ?? {
    status: "pending" as const,
    attempts: 0,
    misconceptions: [],
  };

  const attempts = prev.attempts + 1;
  const cleanedMisconception = input.misconception?.trim();
  const misconceptions =
    cleanedMisconception && !prev.misconceptions.includes(cleanedMisconception)
      ? [...prev.misconceptions, cleanedMisconception]
      : prev.misconceptions;

  let status: ConceptStatusValue = prev.status;
  let phase: LessonPhase = state.phase;
  let maxAttemptsReached = false;

  if (input.verdict === "correct") {
    const struggledBefore =
      prev.attempts >= 1 &&
      (prev.status === "struggled" || prev.misconceptions.length > 0);
    status = struggledBefore ? "struggled" : "mastered";
    phase = "explaining";
  } else if (input.verdict === "partial") {
    phase = "remediating";
    if (attempts >= 3) {
      status = "struggled";
      maxAttemptsReached = true;
    }
  } else {
    status = "struggled";
    phase = "remediating";
    if (attempts >= 3) {
      maxAttemptsReached = true;
    }
  }

  return {
    state: {
      ...state,
      phase,
      conceptStatus: {
        ...state.conceptStatus,
        [targetId]: {
          status,
          attempts,
          misconceptions,
        },
      },
    },
    maxAttemptsReached,
  };
}

export function advanceConcept(
  state: LessonState,
  notes: Notes,
  reason: "mastered" | "skipped" | "max_attempts",
): LessonState {
  if (state.phase === "complete") {
    return state;
  }

  const flat = flattenConcepts(notes);
  if (flat.length === 0) {
    return { ...state, phase: "complete" };
  }

  const currentIndex = flat.findIndex(
    (item) =>
      item.sectionIdx === state.cursor.sectionIdx &&
      item.conceptIdx === state.cursor.conceptIdx,
  );
  if (currentIndex === -1) {
    return { ...state, phase: "complete" };
  }

  const current = flat[currentIndex];
  const prev = state.conceptStatus[current.concept.id] ?? {
    status: "pending" as const,
    attempts: 0,
    misconceptions: [],
  };

  let nextStatus: ConceptStatusValue = prev.status;
  if (reason === "skipped") {
    nextStatus =
      prev.status === "mastered" || prev.status === "struggled"
        ? prev.status
        : "skipped";
  } else if (reason === "max_attempts") {
    nextStatus = "struggled";
  } else {
    nextStatus =
      prev.status === "struggled" || prev.misconceptions.length > 0
        ? "struggled"
        : "mastered";
  }

  const updatedConceptStatus = {
    ...state.conceptStatus,
    [current.concept.id]: {
      ...prev,
      status: nextStatus,
    },
  };

  const next = flat[currentIndex + 1];
  if (!next) {
    return {
      cursor: state.cursor,
      phase: "complete",
      conceptStatus: updatedConceptStatus,
    };
  }

  return {
    cursor: { sectionIdx: next.sectionIdx, conceptIdx: next.conceptIdx },
    phase: "explaining",
    conceptStatus: updatedConceptStatus,
  };
}

export function computeProgress(state: LessonState, notes: Notes) {
  const flat = flattenConcepts(notes);
  const totalConcepts = flat.length;

  let masteredCount = 0;
  let struggledCount = 0;
  let skippedCount = 0;
  for (const { concept } of flat) {
    const st = state.conceptStatus[concept.id]?.status;
    if (st === "mastered") masteredCount++;
    else if (st === "struggled") struggledCount++;
    else if (st === "skipped") skippedCount++;
  }

  if (totalConcepts === 0) {
    return {
      currentNumber: 0,
      totalConcepts: 0,
      completedCount: 0,
      percent: 100,
      masteredCount,
      struggledCount,
      skippedCount,
    };
  }

  const current = getCurrentConcept(notes, state.cursor);
  const completedCount =
    state.phase === "complete"
      ? totalConcepts
      : current
        ? current.number - 1
        : totalConcepts;
  const currentNumber =
    state.phase === "complete"
      ? totalConcepts
      : current
        ? current.number
        : totalConcepts;
  const percent = Math.round((completedCount / totalConcepts) * 100);

  return {
    currentNumber,
    totalConcepts,
    completedCount,
    percent,
    masteredCount,
    struggledCount,
    skippedCount,
  };
}

export function filterNotesByConcepts(notes: Notes, conceptIds: string[]): Notes {
  if (conceptIds.length === 0) return notes;
  const wanted = new Set(conceptIds);
  const sections = notes.sections
    .map((section) => ({
      ...section,
      concepts: section.concepts.filter((c) => wanted.has(c.id)),
    }))
    .filter((section) => section.concepts.length > 0);

  if (sections.length === 0) return notes;
  return {
    ...notes,
    title: `${notes.title} (Focused Review)`,
    sections,
  };
}
