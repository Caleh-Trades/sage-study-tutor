import { generateText, Output } from "ai";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { models } from "@/lib/ai/models";
import { HOMEWORK_SYSTEM_PROMPT } from "@/lib/ai/prompts/homework";
import { HomeworkSchema, type HomeworkQuestion } from "@/lib/ai/schemas";
import { db, isUsingExternalPostgres, schema } from "@/lib/db";
import { sanitizeApiErrorMessage, stripNullBytes } from "@/lib/db/sanitize";
import {
  resolveOrRecoverLessonSession,
  type SessionBackupPayload,
} from "@/lib/handlers/recover-session";
import { computeHomeworkBudget } from "@/lib/homework/budget";
import { flattenConcepts } from "@/lib/lesson/state-machine";
import { ensureSessionId, getSessionId } from "@/lib/session";

const fail = (status: number, error: string) =>
  Response.json({ error }, { status });

function normalizeQuestions(
  raw: HomeworkQuestion[],
  validConceptIds: Set<string>,
  fallbackConceptId: string,
): HomeworkQuestion[] {
  return raw.map((q, idx) => {
    const conceptId = validConceptIds.has(q.conceptId)
      ? q.conceptId
      : fallbackConceptId;

    let options = q.options;
    let answerKey = q.answerKey.trim();

    if (q.type === "mcq" && options && options.length > 0) {
      const exact = options.find(
        (opt) => opt.trim().toLowerCase() === answerKey.toLowerCase(),
      );
      if (exact) {
        answerKey = exact;
      } else {
        const singleLetter = /^([A-Da-d])\)?\.?$/.exec(answerKey);
        if (singleLetter) {
          const i = singleLetter[1].toUpperCase().charCodeAt(0) - 65;
          if (options[i]) answerKey = options[i];
        } else {
          const byBody = options.find((opt) =>
            opt
              .replace(/^[A-Da-d][).:\s-]+/, "")
              .trim()
              .toLowerCase() === answerKey.toLowerCase(),
          );
          if (byBody) answerKey = byBody;
        }
      }
    } else if (q.type !== "mcq") {
      options = null;
    }

    return {
      ...q,
      id: `q${idx + 1}`,
      conceptId,
      options,
      answerKey,
    };
  });
}

export async function POST(req: Request) {
  const ownerId = isUsingExternalPostgres
    ? await getSessionId()
    : ((await getSessionId()) ?? (await ensureSessionId()));
  if (!ownerId) return fail(401, "Session not initialized.");

  let body: {
    sessionId?: string;
    force?: boolean;
    sessionBackup?: SessionBackupPayload;
  };
  try {
    body = await req.json();
  } catch {
    return fail(400, "Invalid JSON body.");
  }

  if (!body.sessionId) return fail(400, "Missing sessionId.");

  try {
    const session = await resolveOrRecoverLessonSession({
      sessionId: body.sessionId,
      ownerId,
      sessionBackup: body.sessionBackup,
    });
    if (!session) return fail(404, "Lesson session not found.");

    const budget = computeHomeworkBudget(
      session.notesSnapshot,
      session.conceptStatus,
    );

    const existing = await db.query.homeworks.findFirst({
      where: eq(schema.homeworks.sessionId, session.id),
    });
    if (existing && !body.force) {
      return Response.json({ homework: existing, budget });
    }

    const budgetPrompt = budget.items
      .map((item) => {
        const missText =
          item.misconceptions.length > 0
            ? item.misconceptions.join("; ")
            : "none";
        return [
          `- conceptId: ${item.conceptId} | Term: ${item.term} (Section: ${item.sectionTitle})`,
          `  questionCount: ${item.questionCount} | struggledInLesson: ${item.struggled} | misconceptions: ${missText}`,
          `  definition: ${item.definition}`,
          `  keyPoints: ${item.keyPoints.join(" | ")}`,
          item.example ? `  example: ${item.example}` : null,
        ]
          .filter(Boolean)
          .join("\n");
      })
      .join("\n\n");

    const { output } = await generateText({
      model: models.smart,
      instructions: HOMEWORK_SYSTEM_PROMPT,
      output: Output.object({ schema: HomeworkSchema }),
      prompt: `Lesson title: "${session.notesSnapshot.title}"
Total questions required: ${budget.totalQuestions}

QUESTION_BUDGET and Study Notes:
${budgetPrompt}`,
    });

    const flat = flattenConcepts(session.notesSnapshot);
    const validIds = new Set(flat.map((f) => f.concept.id));
    const fallbackId = flat[0]?.concept.id ?? "s1c1";
    const questions = stripNullBytes(
      normalizeQuestions(output.questions, validIds, fallbackId),
    );

    const [saved] = await db
      .insert(schema.homeworks)
      .values({
        id: existing?.id ?? nanoid(12),
        sessionId: session.id,
        documentId: session.documentId,
        ownerId,
        questions,
      })
      .onConflictDoUpdate({
        target: schema.homeworks.sessionId,
        set: {
          questions,
          submission: null,
          gradeResult: null,
          gradedAt: null,
        },
      })
      .returning();

    return Response.json({ homework: saved, budget });
  } catch (e) {
    console.error("[homework] generation failed", e);
    return fail(
      500,
      sanitizeApiErrorMessage(
        e,
        "Failed to generate homework. Please try again.",
      ),
    );
  }
}
