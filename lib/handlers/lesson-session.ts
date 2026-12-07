import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { resolveOwnerId } from "@/lib/session";

const fail = (status: number, error: string) =>
  Response.json({ error }, { status });

export async function GET(req: Request) {
  const ownerId = await resolveOwnerId();
  if (!ownerId) return fail(401, "Session not initialized.");

  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get("sessionId");
  const documentId = searchParams.get("documentId");

  if (!sessionId && !documentId) {
    return fail(400, "Provide sessionId or documentId.");
  }

  const session = sessionId
    ? await db.query.lessonSessions.findFirst({
        where: and(
          eq(schema.lessonSessions.id, sessionId),
          eq(schema.lessonSessions.ownerId, ownerId),
        ),
      })
    : await db.query.lessonSessions.findFirst({
        where: and(
          eq(schema.lessonSessions.documentId, documentId!),
          eq(schema.lessonSessions.ownerId, ownerId),
        ),
        orderBy: [desc(schema.lessonSessions.startedAt)],
      });

  if (!session) return fail(404, "Lesson session not found.");
  return Response.json({ session });
}
