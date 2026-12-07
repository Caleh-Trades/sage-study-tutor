import { eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/lib/db/schema";

type Database = PostgresJsDatabase<typeof schema>;

export interface ClaimResult {
  documents: number;
  lessons: number;
  homeworks: number;
}

/**
 * Move this browser's guest documents, lessons, and homework onto an account.
 * Storage keys stay put; access checks use owner id, not the file path.
 * A guest id that is already some account is left alone.
 */
export async function claimGuestData(
  database: Database,
  guestId: string,
  userId: string,
): Promise<ClaimResult> {
  const empty = { documents: 0, lessons: 0, homeworks: 0 };
  if (!guestId || !userId || guestId === userId) return empty;

  const [existingUser] = await database
    .select({ id: schema.authUser.id })
    .from(schema.authUser)
    .where(eq(schema.authUser.id, guestId))
    .limit(1);
  if (existingUser) return empty;

  return database.transaction(async (tx) => {
    const docs = await tx
      .update(schema.documents)
      .set({ ownerId: userId })
      .where(eq(schema.documents.ownerId, guestId))
      .returning({ id: schema.documents.id });
    const lessons = await tx
      .update(schema.lessonSessions)
      .set({ ownerId: userId })
      .where(eq(schema.lessonSessions.ownerId, guestId))
      .returning({ id: schema.lessonSessions.id });
    const homeworkRows = await tx
      .update(schema.homeworks)
      .set({ ownerId: userId })
      .where(eq(schema.homeworks.ownerId, guestId))
      .returning({ id: schema.homeworks.id });
    return {
      documents: docs.length,
      lessons: lessons.length,
      homeworks: homeworkRows.length,
    };
  });
}
