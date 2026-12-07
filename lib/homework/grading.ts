import type {
  ConceptMastery,
  GradeResult,
  HomeworkQuestion,
  Notes,
  QuestionGrade,
} from "@/lib/ai/schemas";
import {
  flattenConcepts,
  type ConceptProgress,
} from "@/lib/lesson/state-machine";

function extractOptionParts(text: string): {
  letter: string | null;
  body: string;
} {
  const trimmed = text.trim();
  const match = /^([A-Da-d])(?:\)|\.|:|\s+-)\s*(.+)$/.exec(trimmed);
  if (match) {
    return { letter: match[1].toUpperCase(), body: match[2].trim() };
  }
  if (/^[A-Da-d]$/.test(trimmed)) {
    return { letter: trimmed.toUpperCase(), body: "" };
  }
  return { letter: null, body: trimmed };
}

function resolveAnswerKeyText(question: HomeworkQuestion): {
  letter: string | null;
  body: string;
  raw: string;
} {
  const raw = question.answerKey.trim();
  const parsed = extractOptionParts(raw);
  if (parsed.letter && !parsed.body && question.options) {
    const idx = parsed.letter.charCodeAt(0) - 65;
    const optionText = question.options[idx];
    if (optionText) {
      const optParsed = extractOptionParts(optionText);
      return {
        letter: parsed.letter,
        body: optParsed.body || optionText.trim(),
        raw: optionText.trim(),
      };
    }
  }
  return { ...parsed, raw };
}

export function scoreMcq(
  question: HomeworkQuestion,
  studentAnswer: string,
): QuestionGrade {
  const trimmedAnswer = studentAnswer.trim();
  const key = resolveAnswerKeyText(question);

  if (!trimmedAnswer) {
    return {
      questionId: question.id,
      score: 0,
      feedback: "No answer was selected.",
      correctAnswerExplanation: `The correct answer is: ${key.raw}`,
      studentAnswer,
      autoGraded: true,
    };
  }

  const student = extractOptionParts(trimmedAnswer);

  let isCorrect = false;
  if (trimmedAnswer.toLowerCase() === key.raw.toLowerCase()) {
    isCorrect = true;
  } else if (student.letter && key.letter && student.letter === key.letter) {
    isCorrect = true;
  } else if (
    student.body &&
    key.body &&
    student.body.toLowerCase() === key.body.toLowerCase()
  ) {
    isCorrect = true;
  }

  return isCorrect
    ? {
        questionId: question.id,
        score: 1,
        feedback: "Correct!",
        correctAnswerExplanation: null,
        studentAnswer,
        autoGraded: true,
      }
    : {
        questionId: question.id,
        score: 0,
        feedback: "Incorrect choice.",
        correctAnswerExplanation: `The correct answer is: ${key.raw}`,
        studentAnswer,
        autoGraded: true,
      };
}

export function computeMastery(
  notes: Notes,
  questions: HomeworkQuestion[],
  questionGrades: Record<string, QuestionGrade>,
  conceptStatus: Record<string, ConceptProgress> = {},
): GradeResult {
  const flat = flattenConcepts(notes);
  const byConcept = new Map<string, HomeworkQuestion[]>();

  for (const q of questions) {
    const list = byConcept.get(q.conceptId) ?? [];
    list.push(q);
    byConcept.set(q.conceptId, list);
  }

  const conceptMastery: ConceptMastery[] = [];
  for (const { section, concept } of flat) {
    const qs = byConcept.get(concept.id);
    if (!qs || qs.length === 0) continue;

    const total = qs.reduce(
      (sum, q) => sum + (questionGrades[q.id]?.score ?? 0),
      0,
    );
    const scorePercent = Math.round((total / qs.length) * 100);
    const progress = conceptStatus[concept.id];
    const struggledInLesson = Boolean(
      progress &&
        (progress.status === "struggled" || progress.misconceptions.length > 0),
    );

    conceptMastery.push({
      conceptId: concept.id,
      term: concept.term,
      sectionTitle: section.title,
      scorePercent,
      questionCount: qs.length,
      status: scorePercent >= 75 ? "mastered" : "needs_review",
      struggledInLesson,
    });
  }

  const overallScore =
    conceptMastery.length > 0
      ? Math.round(
          conceptMastery.reduce((sum, c) => sum + c.scorePercent, 0) /
            conceptMastery.length,
        )
      : 0;

  const weakConceptIds = conceptMastery
    .filter((c) => c.scorePercent < 75)
    .map((c) => c.conceptId);

  return {
    overallScore,
    conceptMastery,
    weakConceptIds,
    questionGrades,
  };
}
