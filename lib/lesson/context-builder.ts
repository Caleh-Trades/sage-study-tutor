import { TUTOR_INSTRUCTIONS_HEADER } from "@/lib/ai/prompts/tutor";
import type { Notes } from "@/lib/ai/schemas";
import {
  flattenConcepts,
  getCurrentConcept,
  type ConceptStatusValue,
  type LessonState,
} from "@/lib/lesson/state-machine";

function statusMarker(
  status: ConceptStatusValue,
  isCurrent: boolean,
): string {
  if (isCurrent) return "▶";
  if (status === "mastered") return "✓";
  if (status === "struggled") return "⚠";
  if (status === "skipped") return "⏭";
  return "·";
}

export function buildTutorSystemPrompt(
  notes: Notes,
  state: LessonState,
  priorSummary?: string,
): string {
  const flat = flattenConcepts(notes);
  const current = getCurrentConcept(notes, state.cursor);

  const notesOutline = flat
    .map(({ concept }) => {
      const st = state.conceptStatus[concept.id]?.status ?? "pending";
      const isCurrent =
        state.phase !== "complete" && current?.concept.id === concept.id;
      return `${statusMarker(st, isCurrent)} ${concept.id} ${concept.term}`;
    })
    .join(" | ");

  const struggledLines = flat
    .map(({ concept }) => {
      const progress = state.conceptStatus[concept.id];
      if (!progress) return null;
      if (progress.status !== "struggled" && progress.misconceptions.length === 0) {
        return null;
      }
      const notesList =
        progress.misconceptions.length > 0
          ? progress.misconceptions.join("; ")
          : "needed multiple attempts";
      return `- ${concept.term} (${concept.id}): ${notesList}`;
    })
    .filter((line): line is string => line !== null);

  const struggledBlock =
    struggledLines.length > 0 ? struggledLines.join("\n") : "(none yet)";

  const summaryBlock =
    priorSummary?.trim() || "(still early in this session)";

  if (state.phase === "complete" || !current) {
    return `${TUTOR_INSTRUCTIONS_HEADER}

## Session state
Progress: Lesson complete (${flat.length} of ${flat.length} concepts covered)
Phase: complete

## Concepts the student struggled with earlier
${struggledBlock}

## Full lesson outline
${notesOutline}

## Earlier in this session (summary)
${summaryBlock}

## Lesson Completed Instructions
The student has finished all concepts in "${notes.title}". Congratulate them warmly, summarize their strengths and any concepts to review, and encourage them to click "Generate Homework" to test their mastery. Do not call tools.`;
  }

  const currentProgress = state.conceptStatus[current.concept.id] ?? {
    status: "pending",
    attempts: 0,
    misconceptions: [],
  };
  const keyPointsText = current.concept.keyPoints
    .map((kp) => `- ${kp}`)
    .join("\n");

  return `${TUTOR_INSTRUCTIONS_HEADER}

## Session state
Lesson Title: "${notes.title}"
Progress: concept ${current.number} of ${current.totalConcepts} — Section "${current.section.title}"
Phase: ${state.phase}   |   Attempts on current concept: ${currentProgress.attempts}

## CURRENT CONCEPT (teach only this)
ID: ${current.concept.id}
Term: ${current.concept.term}
Definition: ${current.concept.definition}
Key points:
${keyPointsText}${current.concept.formula ? `\nFormula: ${current.concept.formula}` : ""}${current.concept.intuition ? `\nIntuition: ${current.concept.intuition}` : ""}
Example: ${current.concept.example ?? "(create a brief everyday example if helpful)"}

## Concepts the student struggled with earlier
${struggledBlock}

## Full lesson outline (for context only — do not teach ahead)
${notesOutline}

## Earlier in this session (summary)
${summaryBlock}`;
}
