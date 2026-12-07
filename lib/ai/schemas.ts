import { z } from "zod";

/**
 * NOTE: All optional fields passed to Output.object({ schema }) use .nullable()
 * rather than .optional() for OpenAI strict JSON schema compatibility.
 * Strict* schemas are used with LLM generation; lenient schemas keep backward
 * compatibility with persisted notes and test fixtures.
 */

export const DiagramNodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  detail: z.string().nullable(),
});

export const DiagramEdgeSchema = z.object({
  from: z.string(),
  to: z.string(),
  label: z.string().nullable(),
});

export const VisualDiagramSchema = z.object({
  kind: z.enum(["flow", "cycle", "hierarchy"]),
  title: z.string(),
  nodes: z.array(DiagramNodeSchema).min(2),
  edges: z.array(DiagramEdgeSchema),
});

export const StudyTableSchema = z.object({
  title: z.string(),
  columns: z.array(z.string()).min(2),
  rows: z.array(z.array(z.string())).min(1),
});

export const StrictConceptSchema = z.object({
  id: z.string(),
  term: z.string(),
  definition: z.string(),
  keyPoints: z.array(z.string()).min(1),
  formula: z.string().nullable(),
  intuition: z.string().nullable(),
  example: z.string().nullable(),
  difficulty: z.enum(["intro", "core", "advanced"]),
});

export const StrictNoteSectionSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  sourcePages: z.array(z.number()),
  diagram: VisualDiagramSchema.nullable(),
  table: StudyTableSchema.nullable(),
  concepts: z.array(StrictConceptSchema).min(1),
});

export const StrictNotesSchema = z.object({
  title: z.string(),
  overview: z.string(),
  sections: z.array(StrictNoteSectionSchema).min(1),
});

export const ConceptSchema = z.object({
  id: z.string(),
  term: z.string(),
  definition: z.string(),
  keyPoints: z.array(z.string()).min(1),
  formula: z.string().nullable().optional(),
  intuition: z.string().nullable().optional(),
  example: z.string().nullable(),
  difficulty: z.enum(["intro", "core", "advanced"]),
});

export const NoteSectionSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  sourcePages: z.array(z.number()),
  diagram: VisualDiagramSchema.nullable().optional(),
  table: StudyTableSchema.nullable().optional(),
  concepts: z.array(ConceptSchema).min(1),
});

export const NotesSchema = z.object({
  title: z.string(),
  overview: z.string(),
  sections: z.array(NoteSectionSchema).min(1),
});

export const TutorVisualSchema = z.object({
  kind: z.enum(["flow", "cycle", "hierarchy", "table", "sketch"]),
  title: z.string(),
  caption: z.string().nullable(),
  nodes: z.array(DiagramNodeSchema).nullable(),
  edges: z.array(DiagramEdgeSchema).nullable(),
  columns: z.array(z.string()).nullable(),
  rows: z.array(z.array(z.string())).nullable(),
  svg: z
    .string()
    .nullable()
    .describe(
      "When kind is 'sketch', clean inline <svg viewBox='0 0 520 280'>...</svg> illustration using simple shapes (rect, circle, ellipse, line, path, polygon, text). Enforce strict zero-overlap geometry: short labels (1-4 words, font-size 12-13), text-anchor='end' with x <= axisX - 10 (axisX >= 110) for labels left of a vertical axis, axis title above axisTop - 12, >= 36px vertical and >= 24px horizontal gap between any <text> and any other <text> or <rect>, and <rect> width >= charCount * 8 + 24. Null otherwise.",
    ),
});

export const HomeworkQuestionSchema = z.object({
  id: z.string(),
  conceptId: z.string(),
  type: z.enum(["mcq", "short", "applied"]),
  prompt: z.string(),
  options: z.array(z.string()).nullable(),
  answerKey: z.string(),
  rubric: z.array(z.string()),
});

export const HomeworkSchema = z.object({
  questions: z.array(HomeworkQuestionSchema).min(1),
});

export const SingleGradeSchema = z.object({
  score: z.number().min(0).max(1),
  feedback: z.string(),
  correctAnswerExplanation: z.string().nullable(),
});

export type DiagramNode = z.infer<typeof DiagramNodeSchema>;
export type DiagramEdge = z.infer<typeof DiagramEdgeSchema>;
export type VisualDiagram = z.infer<typeof VisualDiagramSchema>;
export type StudyTable = z.infer<typeof StudyTableSchema>;
export type TutorVisual = z.infer<typeof TutorVisualSchema>;
export type Concept = z.infer<typeof ConceptSchema>;
export type NoteSection = z.infer<typeof NoteSectionSchema>;
export type Notes = z.infer<typeof NotesSchema>;
export type HomeworkQuestion = z.infer<typeof HomeworkQuestionSchema>;
export type Homework = z.infer<typeof HomeworkSchema>;
export type SingleGrade = z.infer<typeof SingleGradeSchema>;

export interface QuestionGrade {
  questionId: string;
  score: number;
  feedback: string;
  correctAnswerExplanation: string | null;
  studentAnswer: string;
  autoGraded: boolean;
}

export interface ConceptMastery {
  conceptId: string;
  term: string;
  sectionTitle: string;
  scorePercent: number;
  questionCount: number;
  status: "mastered" | "needs_review";
  struggledInLesson: boolean;
}

export interface GradeResult {
  overallScore: number;
  conceptMastery: ConceptMastery[];
  weakConceptIds: string[];
  questionGrades: Record<string, QuestionGrade>;
}

/** Deterministically rewrite section IDs to s1..sN and concept IDs to s1c1.. */
export function normalizeNotesIds(notes: Notes): Notes {
  return {
    ...notes,
    sections: notes.sections.map((section, sIdx) => {
      const sectionId = `s${sIdx + 1}`;
      return {
        ...section,
        id: sectionId,
        concepts: section.concepts.map((concept, cIdx) => ({
          ...concept,
          id: `${sectionId}c${cIdx + 1}`,
        })),
      };
    }),
  };
}
