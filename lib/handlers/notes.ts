import { and, asc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { generateNotesFromChunks } from "@/lib/ai/notes-generator";
import { normalizeNotesIds, NotesSchema } from "@/lib/ai/schemas";
import { db, isUsingExternalPostgres, schema } from "@/lib/db";
import { sanitizeApiErrorMessage, stripNullBytes } from "@/lib/db/sanitize";
import { resolveOwnerId } from "@/lib/session";

const fail = (status: number, error: string) =>
  Response.json({ error }, { status });

interface DocumentChunkBackup {
  id?: string;
  position?: number;
  heading?: string | null;
  pageStart?: number;
  pageEnd?: number;
  text?: string;
  tokenEstimate?: number;
}

interface DocumentBackup {
  filename?: string;
  totalPages?: number;
  lowTextPages?: number[];
  chunks?: DocumentChunkBackup[];
}

async function requireOwnedDocument(documentId: string) {
  const ownerId = await resolveOwnerId();
  if (!ownerId) return { doc: null, ownerId: null };
  const doc = await db.query.documents.findFirst({
    where: and(
      eq(schema.documents.id, documentId),
      eq(schema.documents.ownerId, ownerId),
    ),
  });
  return { doc: doc ?? null, ownerId };
}

async function recoverDocumentForNotes(
  documentId: string,
  backup?: DocumentBackup | null,
) {
  if (isUsingExternalPostgres || !backup?.chunks || backup.chunks.length === 0) {
    return null;
  }

  const validChunks = backup.chunks
    .filter((c) => typeof c.text === "string" && c.text.trim().length > 0)
    .map((c, idx) =>
      stripNullBytes({
        id: nanoid(12),
        documentId,
        position: typeof c.position === "number" ? c.position : idx,
        heading: typeof c.heading === "string" ? c.heading : null,
        pageStart: typeof c.pageStart === "number" ? c.pageStart : 1,
        pageEnd: typeof c.pageEnd === "number" ? c.pageEnd : 1,
        text: c.text!,
        tokenEstimate:
          typeof c.tokenEstimate === "number"
            ? c.tokenEstimate
            : Math.max(1, Math.ceil(c.text!.length / 4)),
      }),
    );

  if (validChunks.length === 0) return null;

  const ownerId = await resolveOwnerId({ createGuest: true });
  const safeFilename =
    (typeof backup.filename === "string" && backup.filename.slice(0, 200)) ||
    "Study Document.pdf";

  await db
    .insert(schema.documents)
    .values({
      id: documentId,
      ownerId,
      filename: safeFilename,
      storageKey: `${ownerId}/${documentId}.pdf`,
      byteSize: 1,
      totalPages: typeof backup.totalPages === "number" ? backup.totalPages : 1,
      lowTextPages: Array.isArray(backup.lowTextPages)
        ? backup.lowTextPages
        : [],
      status: "ready",
    })
    .onConflictDoNothing();

  const existingChunks = await db
    .select()
    .from(schema.chunks)
    .where(eq(schema.chunks.documentId, documentId))
    .orderBy(asc(schema.chunks.position));

  if (existingChunks.length === 0) {
    await db.insert(schema.chunks).values(validChunks).onConflictDoNothing();
  }

  const recoveredDoc = await db.query.documents.findFirst({
    where: eq(schema.documents.id, documentId),
  });

  const chunks =
    existingChunks.length > 0 ? existingChunks : validChunks;

  return recoveredDoc ? { doc: recoveredDoc, chunks } : null;
}

type NotesInsert = (typeof schema.studyNotes.$inferInsert)["notes"];

/**
 * Upsert study notes for a document. Re-creates the document row if this
 * serverless instance lost it, and uses ON CONFLICT so concurrent/duplicate
 * generations can't fail on the unique document_id constraint.
 */
async function persistNotes(
  doc: typeof schema.documents.$inferSelect,
  notes: NotesInsert,
  version: number,
) {
  const cleanDoc = stripNullBytes(doc);
  const cleanNotes = stripNullBytes(notes);
  await db
    .insert(schema.documents)
    .values({ ...cleanDoc })
    .onConflictDoNothing();
  await db
    .insert(schema.studyNotes)
    .values({
      id: nanoid(12),
      documentId: cleanDoc.id,
      version,
      notes: cleanNotes,
    })
    .onConflictDoUpdate({
      target: schema.studyNotes.documentId,
      set: {
        notes: cleanNotes,
        version,
        updatedAt: new Date(),
      },
    });
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const documentId = searchParams.get("documentId");
  if (!documentId) return fail(400, "Missing documentId query parameter.");

  const { doc } = await requireOwnedDocument(documentId);
  if (!doc) return fail(404, "Document not found.");

  const row = await db.query.studyNotes.findFirst({
    where: eq(schema.studyNotes.documentId, documentId),
  });

  return Response.json({
    notes: row?.notes ?? null,
    version: row?.version ?? 0,
  });
}

export async function POST(req: Request) {
  let body: {
    documentId?: string;
    force?: boolean;
    documentBackup?: DocumentBackup | null;
  };
  try {
    body = await req.json();
  } catch {
    return fail(400, "Invalid JSON body.");
  }

  if (!body.documentId) return fail(400, "Missing documentId.");

  const owned = await requireOwnedDocument(body.documentId);
  let doc = owned.doc;
  let recoveredChunks: (typeof schema.chunks.$inferSelect)[] | null = null;

  if (!doc) {
    const recovered = await recoverDocumentForNotes(
      body.documentId,
      body.documentBackup,
    );
    if (recovered) {
      doc = recovered.doc;
      recoveredChunks = recovered.chunks;
    }
  }

  if (!doc) {
    return fail(
      404,
      "Document not found on this server instance. Please re-upload your PDF.",
    );
  }
  if (doc.status !== "ready") {
    return fail(422, "Document is not ready for note generation.");
  }

  const existing = await db.query.studyNotes.findFirst({
    where: eq(schema.studyNotes.documentId, doc.id),
  });
  if (existing && !body.force) {
    return Response.json({ notes: existing.notes, version: existing.version });
  }

  const documentChunks =
    recoveredChunks ??
    (await db
      .select()
      .from(schema.chunks)
      .where(eq(schema.chunks.documentId, doc.id))
      .orderBy(asc(schema.chunks.position)));

  let notes: Awaited<ReturnType<typeof generateNotesFromChunks>>;
  try {
    const rawNotes = await generateNotesFromChunks(doc.filename, documentChunks);
    notes = stripNullBytes(rawNotes);
  } catch (e) {
    console.error("[notes] generation failed", e);
    return fail(
      500,
      sanitizeApiErrorMessage(
        e,
        "Sage couldn't generate notes this time. Please tap Retry.",
      ),
    );
  }

  const nextVersion = existing ? existing.version + 1 : 1;
  try {
    await persistNotes(doc, notes, nextVersion);
  } catch (e) {
    // Saving is best-effort: the student still gets their notes (the client
    // caches them locally), so never fail the request because of storage.
    console.error("[notes] failed to persist notes", e);
  }

  return Response.json({ notes, version: nextVersion });
}

export async function PUT(req: Request) {
  let body: { documentId?: string; filename?: string; notes?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail(400, "Invalid JSON body.");
  }

  if (!body.documentId) return fail(400, "Missing documentId.");

  const parsed = NotesSchema.safeParse(body.notes);
  if (!parsed.success) {
    return fail(400, "Notes payload failed validation.");
  }

  let { doc } = await requireOwnedDocument(body.documentId);
  if (!doc && !isUsingExternalPostgres) {
    const ownerId = await resolveOwnerId({ createGuest: true });
    const safeFilename = stripNullBytes(
      body.filename || parsed.data.title || "Study Document.pdf",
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
    doc =
      (await db.query.documents.findFirst({
        where: eq(schema.documents.id, body.documentId),
      })) ?? null;
  }

  if (!doc) return fail(404, "Document not found.");

  const normalized = stripNullBytes(normalizeNotesIds(parsed.data));
  const existing = await db.query.studyNotes.findFirst({
    where: eq(schema.studyNotes.documentId, doc.id),
  });
  const nextVersion = existing ? existing.version + 1 : 1;

  try {
    await persistNotes(doc, normalized, nextVersion);
  } catch (e) {
    console.error("[notes] failed to save edited notes", e);
    return fail(
      500,
      sanitizeApiErrorMessage(
        e,
        "Couldn't save your notes right now. Please try again.",
      ),
    );
  }

  return Response.json({ notes: normalized, version: nextVersion });
}
