import { and, asc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { generateNotesFromChunks } from "@/lib/ai/notes-generator";
import { NotesSchema } from "@/lib/ai/schemas";
import { db, schema } from "@/lib/db";
import { sanitizeApiErrorMessage, stripNullBytes } from "@/lib/db/sanitize";
import { generateStudyNotesPdf } from "@/lib/pdf/notes-pdf";
import { resolveOwnerId } from "@/lib/session";

const fail = (status: number, error: string) =>
  Response.json({ error }, { status });

function sanitizeFilenameBase(name: string) {
  return (
    name
      .replace(/\.pdf$/i, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-|-$/g, "") || "study-notes"
  );
}

export async function GET(req: Request) {
  try {
    const ownerId = await resolveOwnerId();
    if (!ownerId) return fail(401, "Session not initialized.");

    const { searchParams } = new URL(req.url);
    const documentId = searchParams.get("documentId");
    const download = searchParams.get("download") === "1";
    if (!documentId) return fail(400, "Missing documentId query parameter.");

    const doc = await db.query.documents.findFirst({
      where: and(
        eq(schema.documents.id, documentId),
        eq(schema.documents.ownerId, ownerId),
      ),
    });
    if (!doc) return fail(404, "Document not found.");

    const notesRow = await db.query.studyNotes.findFirst({
      where: eq(schema.studyNotes.documentId, doc.id),
    });

    let notes = notesRow?.notes;
    if (!notes) {
      const documentChunks = await db
        .select()
        .from(schema.chunks)
        .where(eq(schema.chunks.documentId, doc.id))
        .orderBy(asc(schema.chunks.position));
      notes = stripNullBytes(
        await generateNotesFromChunks(doc.filename, documentChunks),
      );
      try {
        await db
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
          });
      } catch (e) {
        console.error("[notes-pdf] failed to persist generated notes", e);
      }
    }

    const pdfBytes = await generateStudyNotesPdf(notes);
    const safeBase = sanitizeFilenameBase(doc.filename);

    return new Response(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeBase}-study-notes.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[notes-pdf GET] failed", e);
    return fail(
      500,
      sanitizeApiErrorMessage(e, "Failed to generate study notes PDF."),
    );
  }
}

export async function POST(req: Request) {
  let body: { notes?: unknown; filename?: string; download?: boolean };
  try {
    body = await req.json();
  } catch {
    return fail(400, "Invalid JSON body.");
  }

  const parsed = NotesSchema.safeParse(body.notes);
  if (!parsed.success) {
    return fail(400, "Invalid notes payload.");
  }

  try {
    const pdfBytes = await generateStudyNotesPdf(parsed.data);
    const safeBase = sanitizeFilenameBase(body.filename || parsed.data.title);

    return new Response(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${body.download ? "attachment" : "inline"}; filename="${safeBase}-study-notes.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[notes-pdf POST] failed", e);
    return fail(
      500,
      sanitizeApiErrorMessage(e, "Failed to render study notes PDF."),
    );
  }
}
