import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import {
  HomeworkSchema,
  NotesSchema,
  type HomeworkQuestion,
  type Notes,
} from "@/lib/ai/schemas";
import { db, isUsingExternalPostgres, schema } from "@/lib/db";
import { stripNullBytes } from "@/lib/db/sanitize";
import type {
  ConceptProgress,
  LessonCursor,
  LessonPhase,
} from "@/lib/lesson/state-machine";

export interface SessionBackupPayload {
  id: string;
  documentId: string;
  notesVersion?: number;
  notes: Notes;
  cursor: LessonCursor;
  phase: LessonPhase;
  conceptStatus: Record<string, ConceptProgress>;
}

export interface HomeworkBackupPayload {
  id: string;
  sessionId: string;
  documentId: string;
  questions: HomeworkQuestion[];
}

export async function resolveOrRecoverLessonSession({
  sessionId,
  ownerId,
  sessionBackup,
}: {
  sessionId: string;
  ownerId: string;
  sessionBackup?: SessionBackupPayload | null;
}) {
  const existing = await db.query.lessonSessions.findFirst({
    where: and(
      eq(schema.lessonSessions.id, sessionId),
      eq(schema.lessonSessions.ownerId, ownerId),
    ),
  });
  if (existing) return existing;

  if (isUsingExternalPostgres || !sessionBackup?.notes) {
    return null;
  }

  const parsedNotes = NotesSchema.safeParse(sessionBackup.notes);
  if (!parsedNotes.success) return null;

  const cleanNotes = stripNullBytes(parsedNotes.data);
  const docId = sessionBackup.documentId || nanoid(12);
  const notesVersion = sessionBackup.notesVersion ?? 1;

  await db
    .insert(schema.documents)
    .values({
      id: docId,
      ownerId,
      filename: (cleanNotes.title || "Study Document.pdf").slice(0, 200),
      storageKey: `${ownerId}/${docId}.pdf`,
      byteSize: 1,
      status: "ready",
    })
    .onConflictDoNothing();

  await db
    .insert(schema.studyNotes)
    .values({
      id: nanoid(12),
      documentId: docId,
      version: notesVersion,
      notes: cleanNotes,
    })
    .onConflictDoNothing();

  await db
    .insert(schema.lessonSessions)
    .values({
      id: sessionId,
      documentId: docId,
      ownerId,
      notesVersion,
      notesSnapshot: cleanNotes,
      cursor: stripNullBytes(
        sessionBackup.cursor ?? { sectionIdx: 0, conceptIdx: 0 },
      ),
      phase: sessionBackup.phase ?? "explaining",
      conceptStatus: stripNullBytes(sessionBackup.conceptStatus ?? {}),
      messages: [],
    })
    .onConflictDoNothing();

  return (
    (await db.query.lessonSessions.findFirst({
      where: and(
        eq(schema.lessonSessions.id, sessionId),
        eq(schema.lessonSessions.ownerId, ownerId),
      ),
    })) ?? null
  );
}

export async function resolveOrRecoverHomework({
  homeworkId,
  ownerId,
  homeworkBackup,
  sessionBackup,
}: {
  homeworkId: string;
  ownerId: string;
  homeworkBackup?: HomeworkBackupPayload | null;
  sessionBackup?: SessionBackupPayload | null;
}) {
  const existing = await db.query.homeworks.findFirst({
    where: and(
      eq(schema.homeworks.id, homeworkId),
      eq(schema.homeworks.ownerId, ownerId),
    ),
  });
  if (existing) return existing;

  if (
    isUsingExternalPostgres ||
    !homeworkBackup?.questions ||
    !sessionBackup?.notes
  ) {
    return null;
  }

  const parsedQuestions = HomeworkSchema.safeParse({
    questions: homeworkBackup.questions,
  });
  if (!parsedQuestions.success) return null;

  const cleanQuestions = stripNullBytes(parsedQuestions.data.questions);

  const recoveredSession = await resolveOrRecoverLessonSession({
    sessionId: homeworkBackup.sessionId || sessionBackup.id,
    ownerId,
    sessionBackup,
  });
  if (!recoveredSession) return null;

  await db
    .insert(schema.homeworks)
    .values({
      id: homeworkId,
      sessionId: recoveredSession.id,
      documentId: recoveredSession.documentId,
      ownerId,
      questions: cleanQuestions,
    })
    .onConflictDoNothing();

  return (
    (await db.query.homeworks.findFirst({
      where: and(
        eq(schema.homeworks.id, homeworkId),
        eq(schema.homeworks.ownerId, ownerId),
      ),
    })) ?? null
  );
}
