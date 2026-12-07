import { generateText, Output } from "ai";
import { and, eq } from "drizzle-orm";
import { models } from "@/lib/ai/models";
import { GRADER_SYSTEM_PROMPT } from "@/lib/ai/prompts/grader";
import { SingleGradeSchema, type QuestionGrade } from "@/lib/ai/schemas";
import { db, isUsingExternalPostgres, schema } from "@/lib/db";
import { sanitizeApiErrorMessage, stripNullBytes } from "@/lib/db/sanitize";
import {
  resolveOrRecoverHomework,
  type HomeworkBackupPayload,
  type SessionBackupPayload,
} from "@/lib/handlers/recover-session";
import { computeMastery, scoreMcq } from "@/lib/homework/grading";
import { flattenConcepts } from "@/lib/lesson/state-machine";
import { ensureSessionId, getSessionId } from "@/lib/session";

const fail = (status: number, error: string) =>
  Response.json({ error }, { status });

export async function POST(req: Request) {
  const ownerId = isUsingExternalPostgres
    ? await getSessionId()
    : ((await getSessionId()) ?? (await ensureSessionId()));
  if (!ownerId) return fail(401, "Session not initialized.");

  let body: {
    homeworkId?: string;
    answers?: Record<string, string>;
    homeworkBackup?: HomeworkBackupPayload;
    sessionBackup?: SessionBackupPayload;
  };
  try {
    body = await req.json();
  } catch {
    return fail(400, "Invalid JSON body.");
  }

  if (!body.homeworkId || !body.answers || typeof body.answers !== "object") {
    return fail(400, "Missing homeworkId or answers.");
  }

  try {
    const homework = await resolveOrRecoverHomework({
      homeworkId: body.homeworkId,
      ownerId,
      homeworkBackup: body.homeworkBackup,
      sessionBackup: body.sessionBackup,
    });
    if (!homework) return fail(404, "Homework not found.");

    const session = await db.query.lessonSessions.findFirst({
      where: and(
        eq(schema.lessonSessions.id, homework.sessionId),
        eq(schema.lessonSessions.ownerId, ownerId),
      ),
    });
    if (!session) return fail(404, "Lesson session not found.");

    const conceptMap = new Map(
      flattenConcepts(session.notesSnapshot).map((f) => [f.concept.id, f.concept]),
    );

    const answers = stripNullBytes(body.answers);
    const gradedEntries = await Promise.all(
      homework.questions.map(async (q): Promise<[string, QuestionGrade]> => {
        const studentAnswer = String(answers[q.id] ?? "").trim();

        if (q.type === "mcq") {
          return [q.id, scoreMcq(q, studentAnswer)];
        }

        if (!studentAnswer) {
          return [
            q.id,
            {
              questionId: q.id,
              score: 0,
              feedback: "No answer was submitted.",
              correctAnswerExplanation: `Expected key points: ${q.answerKey}`,
              studentAnswer,
              autoGraded: true,
            },
          ];
        }

        const concept = conceptMap.get(q.conceptId);
        const { output } = await generateText({
          model: models.smart,
          instructions: GRADER_SYSTEM_PROMPT,
          output: Output.object({ schema: SingleGradeSchema }),
          prompt: [
            `Concept: ${concept?.term ?? q.conceptId}`,
            concept ? `Concept definition: ${concept.definition}` : null,
            `Question (${q.type}): ${q.prompt}`,
            `Answer key: ${q.answerKey}`,
            `Rubric:\n${q.rubric.map((r) => `- ${r}`).join("\n")}`,
            `Student's answer: ${studentAnswer}`,
          ]
            .filter(Boolean)
            .join("\n\n"),
        });

        return [
          q.id,
          {
            questionId: q.id,
            score: output.score,
            feedback: output.feedback,
            correctAnswerExplanation: output.correctAnswerExplanation,
            studentAnswer,
            autoGraded: false,
          },
        ];
      }),
    );

    const questionGrades = Object.fromEntries(gradedEntries);
    const gradeResult = stripNullBytes(
      computeMastery(
        session.notesSnapshot,
        homework.questions,
        questionGrades,
        session.conceptStatus,
      ),
    );

    try {
      await db
        .update(schema.homeworks)
        .set({
          submission: answers,
          gradeResult,
          gradedAt: new Date(),
        })
        .where(eq(schema.homeworks.id, homework.id));
    } catch (e) {
      console.error("[grade] failed to persist grade result", e);
    }

    return Response.json({ gradeResult });
  } catch (e) {
    console.error("[grade] failed", e);
    return fail(
      500,
      sanitizeApiErrorMessage(e, "Failed to grade homework. Please try again."),
    );
  }
}
