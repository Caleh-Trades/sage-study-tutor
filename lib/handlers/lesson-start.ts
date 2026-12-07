import { and, asc, desc, eq, ne } from "drizzle-orm";
import { nanoid } from "nanoid";
import { generateNotesFromChunks } from "@/lib/ai/notes-generator";
import { NotesSchema, type Notes } from "@/lib/ai/schemas";
import { db, isUsingExternalPostgres, schema } from "@/lib/db";
import { sanitizeApiErrorMessage, stripNullBytes } from "@/lib/db/sanitize";
import {
  createInitialLessonState,
  filterNotesByConcepts,
} from "@/lib/lesson/state-machine";
import { ensureSessionId, getSessionId } from "@/lib/session";

const fail = (status: number, error: string) =>
  Response.json({ error }, { status });

export async function POST(req: Request) {
  try {
    const ownerId = isUsingExternalPostgres
      ? await getSessionId()
      : ((await getSessionId()) ?? (await ensureSessionId()));
    if (!ownerId) return fail(401, "Session not initialized.");

    let body: {
      documentId?: string;
      conceptIds?: string[];
      forceNew?: boolean;
      notesBackup?: Notes;
      notesVersion?: number;
      filename?: string;
    };
    try {
      body = await req.json();
    } catch {
      return fail(400, "Invalid JSON body.");
    }

    if (!body.documentId) return fail(400, "Missing documentId.");

    let doc = await db.query.documents.findFirst({
      where: and(
        eq(schema.documents.id, body.documentId),
        eq(schema.documents.ownerId, ownerId),
      ),
    });

    if (!doc && !isUsingExternalPostgres && body.notesBackup) {
      const parsed = NotesSchema.safeParse(body.notesBackup);
      if (parsed.success) {
        const cleanNotes = stripNullBytes(parsed.data);
        const safeFilename = stripNullBytes(
          body.filename || cleanNotes.title || "Study Document.pdf",
        ).slice(0, 200);
        await db
          .insert(schema.documents)
          .values({
            id: body.documentId,
            ownerId,
            filename: safeFilename,
            storageKey: `${ownerId}/${body.documentId}.pdf`,
            byteSize: 1,
            status: "ready",
          })
          .onConflictDoNothing();
        await db
          .insert(schema.studyNotes)
          .values({
            id: nanoid(12),
            documentId: body.documentId,
            version: body.notesVersion ?? 1,
            notes: cleanNotes,
          })
          .onConflictDoNothing();
        doc = await db.query.documents.findFirst({
          where: and(
            eq(schema.documents.id, body.documentId),
            eq(schema.documents.ownerId, ownerId),
          ),
        });
      }
    }

    if (!doc) return fail(404, "Document not found.");
    if (doc.status !== "ready") {
      return fail(422, "Document is not ready yet.");
    }

    let notesRow = await db.query.studyNotes.findFirst({
      where: eq(schema.studyNotes.documentId, doc.id),
    });

    if (!notesRow && !isUsingExternalPostgres && body.notesBackup) {
      const parsed = NotesSchema.safeParse(body.notesBackup);
      if (parsed.success) {
        const cleanNotes = stripNullBytes(parsed.data);
        const [inserted] = await db
          .insert(schema.studyNotes)
          .values({
            id: nanoid(12),
            documentId: doc.id,
            version: body.notesVersion ?? 1,
            notes: cleanNotes,
          })
          .onConflictDoNothing()
          .returning();
        notesRow =
          inserted ??
          (await db.query.studyNotes.findFirst({
            where: eq(schema.studyNotes.documentId, doc.id),
          }));
      }
    }

    if (!notesRow) {
      const documentChunks = await db
        .select()
        .from(schema.chunks)
        .where(eq(schema.chunks.documentId, doc.id))
        .orderBy(asc(schema.chunks.position));
      const notes = stripNullBytes(
        await generateNotesFromChunks(doc.filename, documentChunks),
      );
      const [inserted] = await db
        .insert(schema.studyNotes)
        .values({
          id: nanoid(12),
          documentId: doc.id,
          version: 1,
          notes,
        })
        .onConflictDoUpdate({
          target: schema.studyNotes.documentId,
          set: {
            notes,
            updatedAt: new Date(),
          },
        })
        .returning();
      notesRow = inserted;
    }

    const hasFilter = Boolean(body.conceptIds && body.conceptIds.length > 0);
    if (!body.forceNew && !hasFilter) {
      const existing = await db.query.lessonSessions.findFirst({
        where: and(
          eq(schema.lessonSessions.documentId, doc.id),
          eq(schema.lessonSessions.ownerId, ownerId),
          eq(schema.lessonSessions.notesVersion, notesRow.version),
          ne(schema.lessonSessions.phase, "complete"),
        ),
        orderBy: [desc(schema.lessonSessions.startedAt)],
      });
      if (existing) {
        return Response.json({ session: existing });
      }
    }

    const notesSnapshot = stripNullBytes(
      hasFilter
        ? filterNotesByConcepts(notesRow.notes, body.conceptIds!)
        : notesRow.notes,
    );

    const initialState = createInitialLessonState(notesSnapshot);

    const [session] = await db
      .insert(schema.lessonSessions)
      .values({
        id: nanoid(12),
        documentId: doc.id,
        ownerId,
        notesVersion: notesRow.version,
        notesSnapshot,
        cursor: initialState.cursor,
        phase: initialState.phase,
        conceptStatus: initialState.conceptStatus,
        messages: [],
      })
      .returning();

    return Response.json({ session }, { status: 201 });
  } catch (e) {
    console.error("[lesson-start] failed", e);
    return fail(
      500,
      sanitizeApiErrorMessage(e, "Could not start the lesson. Please try again."),
    );
  }
}
