import "server-only";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import {
  computeProgress,
  type LessonPhase,
} from "@/lib/lesson/state-machine";

export interface AttendedLesson {
  id: string;
  documentId: string;
  title: string;
  filename: string;
  phase: LessonPhase;
  percent: number;
  startedAt: Date;
  completedAt: Date | null;
  homeworkId: string | null;
  homeworkGraded: boolean;
}

export async function listAttendedLessons(ownerId: string): Promise<AttendedLesson[]> {
  const [sessions, homeworkRows] = await Promise.all([
    db
      .select({
        id: schema.lessonSessions.id,
        documentId: schema.lessonSessions.documentId,
        phase: schema.lessonSessions.phase,
        cursor: schema.lessonSessions.cursor,
        conceptStatus: schema.lessonSessions.conceptStatus,
        notesSnapshot: schema.lessonSessions.notesSnapshot,
        startedAt: schema.lessonSessions.startedAt,
        completedAt: schema.lessonSessions.completedAt,
        filename: schema.documents.filename,
      })
      .from(schema.lessonSessions)
      .innerJoin(
        schema.documents,
        eq(schema.documents.id, schema.lessonSessions.documentId),
      )
      .where(eq(schema.lessonSessions.ownerId, ownerId))
      .orderBy(desc(schema.lessonSessions.startedAt)),
    db
      .select({
        id: schema.homeworks.id,
        sessionId: schema.homeworks.sessionId,
        gradedAt: schema.homeworks.gradedAt,
      })
      .from(schema.homeworks)
      .where(eq(schema.homeworks.ownerId, ownerId)),
  ]);

  const homeworkBySession = new Map(homeworkRows.map((row) => [row.sessionId, row]));

  return sessions.map((session) => {
    const homework = homeworkBySession.get(session.id);
    let percent = session.phase === "complete" ? 100 : 0;
    try {
      percent = computeProgress(
        {
          cursor: session.cursor,
          phase: session.phase,
          conceptStatus: session.conceptStatus,
        },
        session.notesSnapshot,
      ).percent;
    } catch {
      percent = session.phase === "complete" ? 100 : 0;
    }
    const title =
      typeof session.notesSnapshot?.title === "string" && session.notesSnapshot.title.trim()
        ? session.notesSnapshot.title
        : session.filename;
    return {
      id: session.id,
      documentId: session.documentId,
      title,
      filename: session.filename,
      phase: session.phase,
      percent,
      startedAt: session.startedAt,
      completedAt: session.completedAt,
      homeworkId: homework?.id ?? null,
      homeworkGraded: Boolean(homework?.gradedAt),
    };
  });
}
