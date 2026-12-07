import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Notes } from "@/lib/ai/schemas";
import { claimGuestData } from "@/lib/accounts";
import { BOOTSTRAP_SQL } from "@/lib/db/bootstrap";
import * as schema from "@/lib/db/schema";
import { safeNextPath } from "@/lib/safe-next";

const notes = {
  title: "Cell Transport",
  overview: "How molecules cross membranes.",
  sections: [
    {
      id: "s1",
      title: "Passive Transport",
      summary: "No energy required.",
      sourcePages: [1],
      concepts: [
        {
          id: "c1",
          term: "Diffusion",
          definition: "Movement from high to low concentration.",
          keyPoints: ["No ATP"],
          example: null,
          difficulty: "intro",
        },
      ],
    },
  ],
} as Notes;

let dir = "";
let client: PGlite;
let db: PostgresJsDatabase<typeof schema>;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "sage-accounts-"));
  client = new PGlite(dir);
  await client.exec(BOOTSTRAP_SQL);
  db = drizzle(client, { schema }) as unknown as PostgresJsDatabase<typeof schema>;
});

afterAll(async () => {
  await client.close();
  await rm(dir, { recursive: true, force: true });
});

async function seedOwned(ownerId: string, documentId: string, sessionId: string) {
  await db.insert(schema.documents).values({
    id: documentId,
    ownerId,
    filename: `${documentId}.pdf`,
    storageKey: `${ownerId}/${documentId}.pdf`,
    byteSize: 10,
    status: "ready",
  });
  await db.insert(schema.lessonSessions).values({
    id: sessionId,
    documentId,
    ownerId,
    notesSnapshot: notes,
    cursor: { sectionIdx: 0, conceptIdx: 0 },
    phase: "explaining",
    conceptStatus: {},
  });
  await db.insert(schema.homeworks).values({
    id: `${sessionId}-hw`,
    sessionId,
    documentId,
    ownerId,
    questions: [],
  });
}

describe("claimGuestData", () => {
  it("moves a browser's lessons onto the account and leaves other visitors alone", async () => {
    await seedOwned("guest-1", "doc-1", "lesson-1");
    await seedOwned("guest-2", "doc-2", "lesson-2");

    const result = await claimGuestData(db, "guest-1", "user-a");
    expect(result).toEqual({ documents: 1, lessons: 1, homeworks: 1 });

    const moved = await db
      .select({ ownerId: schema.lessonSessions.ownerId })
      .from(schema.lessonSessions)
      .where(eq(schema.lessonSessions.id, "lesson-1"));
    const stayed = await db
      .select({ ownerId: schema.documents.ownerId })
      .from(schema.documents)
      .where(eq(schema.documents.id, "doc-2"));
    expect(moved[0]?.ownerId).toBe("user-a");
    expect(stayed[0]?.ownerId).toBe("guest-2");
  });

  it("does not take rows that already belong to an account", async () => {
    const now = new Date();
    await db.insert(schema.authUser).values({
      id: "user-b",
      name: "Bee",
      email: "bee@example.com",
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    await seedOwned("user-b", "doc-b", "lesson-b");

    const result = await claimGuestData(db, "user-b", "user-a");
    expect(result).toEqual({ documents: 0, lessons: 0, homeworks: 0 });

    const row = await db
      .select({ ownerId: schema.lessonSessions.ownerId })
      .from(schema.lessonSessions)
      .where(eq(schema.lessonSessions.id, "lesson-b"));
    expect(row[0]?.ownerId).toBe("user-b");
  });

  it("ignores empty or identical ids", async () => {
    expect(await claimGuestData(db, "", "user-a")).toEqual({
      documents: 0,
      lessons: 0,
      homeworks: 0,
    });
    expect(await claimGuestData(db, "user-a", "user-a")).toEqual({
      documents: 0,
      lessons: 0,
      homeworks: 0,
    });
  });
});

describe("safeNextPath", () => {
  it("keeps in-app paths and rejects off-site redirects", () => {
    expect(safeNextPath("/lessons")).toBe("/lessons");
    expect(safeNextPath("/documents/abc/lesson?sessionId=1")).toBe(
      "/documents/abc/lesson?sessionId=1",
    );
    expect(safeNextPath("https://evil.example")).toBe("/lessons");
    expect(safeNextPath("//evil.example")).toBe("/lessons");
    expect(safeNextPath(null)).toBe("/lessons");
  });
});
