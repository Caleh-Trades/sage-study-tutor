import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  tool,
  toUIMessageStream,
} from "ai";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { models } from "@/lib/ai/models";
import { TutorVisualSchema } from "@/lib/ai/schemas";
import { db, isUsingExternalPostgres, schema } from "@/lib/db";
import { stripNullBytes } from "@/lib/db/sanitize";
import {
  resolveOrRecoverLessonSession,
  type SessionBackupPayload,
} from "@/lib/handlers/recover-session";
import { buildTutorSystemPrompt } from "@/lib/lesson/context-builder";
import {
  advanceConcept,
  getCurrentConcept,
  recordAnswer,
  type LessonMessageRecord,
  type LessonState,
} from "@/lib/lesson/state-machine";
import { ensureSessionId, getSessionId } from "@/lib/session";

const fail = (status: number, error: string) =>
  Response.json({ error }, { status });

function extractMessageText(message?: LessonMessageRecord): string {
  if (!message) return "";
  return message.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("\n")
    .trim();
}

/** Strip any text or show_visual parts emitted before record_answer/advance_concept. */
function cleanAssistantMessages(
  messages: LessonMessageRecord[],
): LessonMessageRecord[] {
  return messages.map((m) => {
    if (m.role !== "assistant") return m;
    let lastStateToolIdx = -1;
    for (let i = 0; i < m.parts.length; i++) {
      const t = m.parts[i].type;
      if (t === "tool-record_answer" || t === "tool-advance_concept") {
        lastStateToolIdx = i;
      }
    }
    if (lastStateToolIdx === -1) return m;
    return {
      ...m,
      parts: m.parts.filter(
        (p, idx) =>
          idx >= lastStateToolIdx ||
          (p.type !== "text" && p.type !== "tool-show_visual"),
      ),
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
    messages?: LessonMessageRecord[];
    sessionBackup?: SessionBackupPayload;
  };
  try {
    body = await req.json();
  } catch {
    return fail(400, "Invalid JSON body.");
  }

  if (!body.sessionId || !Array.isArray(body.messages)) {
    return fail(400, "Missing sessionId or messages.");
  }

  const session = await resolveOrRecoverLessonSession({
    sessionId: body.sessionId,
    ownerId,
    sessionBackup: body.sessionBackup,
  });
  if (!session) return fail(404, "Lesson session not found.");

  let workingState: LessonState = {
    cursor: session.cursor,
    phase: session.phase,
    conceptStatus: session.conceptStatus,
  };

  const incomingMessages = body.messages;
  const lastUserMessage = [...incomingMessages]
    .reverse()
    .find((m) => m.role === "user");
  const lastUserText = extractMessageText(lastUserMessage);

  if (lastUserText.includes("[ACTION:SKIP]")) {
    workingState = advanceConcept(
      workingState,
      session.notesSnapshot,
      "skipped",
    );
  } else if (
    lastUserText &&
    !lastUserText.startsWith("[ACTION:") &&
    workingState.phase === "explaining"
  ) {
    workingState = { ...workingState, phase: "checking" };
  }

  const instructions = buildTutorSystemPrompt(
    session.notesSnapshot,
    workingState,
  );

  const windowedMessages = incomingMessages.slice(-14);

  const tools = {
    record_answer: tool({
      description:
        "Record whether the student's answer to the check-for-understanding question was correct, partial, or incorrect.",
      inputSchema: z.object({
        conceptId: z.string(),
        verdict: z.enum(["correct", "partial", "incorrect"]),
        misconception: z
          .string()
          .nullable()
          .describe(
            "Short phrase describing what the student misunderstood, or null if correct",
          ),
      }),
      execute: async (input) => {
        const res = recordAnswer(workingState, session.notesSnapshot, input);
        workingState = res.state;
        const activeId =
          getCurrentConcept(session.notesSnapshot, workingState.cursor)
            ?.concept.id ?? input.conceptId;
        return {
          ok: true,
          attempts: workingState.conceptStatus[activeId]?.attempts ?? 1,
          phase: workingState.phase,
          maxAttemptsReached: res.maxAttemptsReached,
        };
      },
    }),
    advance_concept: tool({
      description:
        "Move the lesson cursor to the next concept after mastering a concept or reaching 3 failed attempts.",
      inputSchema: z.object({
        reason: z.enum(["mastered", "skipped", "max_attempts"]),
      }),
      execute: async ({ reason }) => {
        workingState = advanceConcept(
          workingState,
          session.notesSnapshot,
          reason,
        );
        if (workingState.phase === "complete") {
          return { lessonComplete: true, nextConcept: null };
        }
        const cur = getCurrentConcept(
          session.notesSnapshot,
          workingState.cursor,
        );
        return {
          lessonComplete: false,
          sectionTitle: cur?.section.title ?? null,
          nextConcept: cur?.concept ?? null,
        };
      },
    }),
    show_visual: tool({
      description:
        "Display a visual sketch, flowchart, cycle diagram, hierarchy, or comparison table inside the chat to help the student understand the current concept.",
      inputSchema: TutorVisualSchema,
      execute: async () => ({ displayed: true }),
    }),
  };

  const result = streamText({
    model: models.fast,
    instructions,
    messages: await convertToModelMessages(windowedMessages),
    stopWhen: isStepCount(6),
    tools,
  });

  // Ensure the stream finishes and persists even if the client disconnects.
  result.consumeStream();

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: incomingMessages,
      messageMetadata: ({ part }) => {
        if (part.type === "finish") {
          return { lessonState: workingState };
        }
        return undefined;
      },
      onEnd: async ({ messages }) => {
        try {
          const cleaned = stripNullBytes(
            cleanAssistantMessages(messages as LessonMessageRecord[]),
          );
          await db
            .update(schema.lessonSessions)
            .set({
              cursor: workingState.cursor,
              phase: workingState.phase,
              conceptStatus: workingState.conceptStatus,
              messages: cleaned,
              completedAt:
                workingState.phase === "complete"
                  ? (session.completedAt ?? new Date())
                  : null,
            })
            .where(eq(schema.lessonSessions.id, session.id));
        } catch (e) {
          console.error("[lesson-chat] failed to persist messages", e);
        }
      },
    }),
  });
}
