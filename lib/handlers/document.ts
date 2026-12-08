import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { resolveOwnerId } from "@/lib/session";

const fail = (status: number, error: string) =>
  Response.json({ error }, { status });

export async function GET(req: Request) {
  const ownerId = await resolveOwnerId();
  if (!ownerId) return fail(401, "Session not initialized.");

  const { searchParams } = new URL(req.url);
  const documentId = searchParams.get("documentId");
  if (!documentId) return fail(400, "Missing documentId query parameter.");

  const doc = await db.query.documents.findFirst({
    where: and(
      eq(schema.documents.id, documentId),
      eq(schema.documents.ownerId, ownerId),
    ),
  });
  if (!doc) return fail(404, "Document not found.");

  const chunks = await db
    .select()
    .from(schema.chunks)
    .where(eq(schema.chunks.documentId, doc.id))
    .orderBy(asc(schema.chunks.position));

  const existingNotes = await db.query.studyNotes.findFirst({
    where: eq(schema.studyNotes.documentId, doc.id),
  });

  return Response.json({
    doc,
    chunks,
    hasNotes: Boolean(existingNotes),
  });
}
